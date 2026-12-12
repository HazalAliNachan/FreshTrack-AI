import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Heart,
  MessageSquare,
  Search,
  Send,
  ShoppingCart,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  DIETARY_PREFERENCES,
  type ScoredRecipe,
} from '../lib/freshtrack';
import { generateRecipeSvgDataUri, resolveRecipeImageUrl } from '../lib/foodImages';

interface RecipeFinderPageProps {
  recipes: ScoredRecipe[];
  initialSearch?: string;
  initialRecipeId?: number | null;
  onClearFocusRecipe?: () => void;
  onRefresh: () => Promise<void>;
  onToast?: (text: string, type?: 'success' | 'error' | 'info') => void;
}

const MEAL_TYPE_TABS = ['All', 'Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const;

function matchesMealType(recipe: ScoredRecipe, mealTab: string): boolean {
  if (mealTab === 'All') return true;
  const cat = recipe.category.toLowerCase();
  if (mealTab === 'Breakfast') return cat.includes('breakfast');
  if (mealTab === 'Lunch') {
    return cat.includes('lunch') || cat.includes('meals') || cat.includes('vegan') || cat.includes('healthy');
  }
  if (mealTab === 'Dinner') {
    return cat.includes('dinner') || cat.includes('meals') || cat.includes('vegan');
  }
  if (mealTab === 'Snacks') {
    return cat.includes('snack') || cat.includes('dessert') || cat.includes('healthy') || recipe.cooking_time <= 15;
  }
  return true;
}

export const RecipeFinderPage: React.FC<RecipeFinderPageProps> = ({
  recipes,
  initialSearch = '',
  initialRecipeId = null,
  onClearFocusRecipe,
  onRefresh,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<'browse' | 'assistant'>('browse');
  const [search, setSearch] = useState(initialSearch);
  const [mealType, setMealType] = useState<string>('All');
  const [category, setCategory] = useState('All');
  const [dietFilter, setDietFilter] = useState('User Preference');
  const [maxTime, setMaxTime] = useState(120);
  const [onlyCookable, setOnlyCookable] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [modalRecipeId, setModalRecipeId] = useState<number | null>(initialRecipeId);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Offline AI Cooking Assistant state
  const [question, setQuestion] = useState('');
  const [assistantAnswer, setAssistantAnswer] = useState<string>('');
  const [assistantRecipes, setAssistantRecipes] = useState<ScoredRecipe[]>([]);
  const [asking, setAsking] = useState(false);

  const closeModal = useCallback(() => {
    setModalRecipeId(null);
    onClearFocusRecipe?.();
  }, [onClearFocusRecipe]);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    if (initialRecipeId) {
      setModalRecipeId(initialRecipeId);
      setActiveTab('browse');
    }
  }, [initialRecipeId]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    recipes.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return ['All', ...Array.from(set).sort()];
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      if (!matchesMealType(r, mealType)) return false;
      if (category !== 'All' && r.category !== category) return false;
      if ((r.cooking_time ?? 0) > maxTime) return false;
      if (onlyCookable && (r.missing_required_count ?? 0) > 0) return false;
      if (favoritesOnly && !r.is_favorite) return false;
      if (dietFilter !== 'User Preference' && dietFilter !== 'All') {
        const compat: Record<string, string[]> = {
          Vegan: ['Vegan'],
          Vegetarian: ['Vegan', 'Vegetarian'],
          Eggetarian: ['Vegan', 'Vegetarian', 'Eggetarian'],
          'Non-Vegetarian': ['Vegan', 'Vegetarian', 'Eggetarian', 'Non-Vegetarian'],
          Any: ['Vegan', 'Vegetarian', 'Eggetarian', 'Non-Vegetarian'],
        };
        if (!(compat[dietFilter] || compat.Any).includes(r.dietary_category)) return false;
      }
      if (q) {
        const ingNames = Array.isArray(r.ingredients) ? r.ingredients.map((i) => i.name).join(' ') : '';
        const hay = `${r.name ?? ''} ${r.category ?? ''} ${r.description ?? ''} ${ingNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recipes, search, mealType, category, dietFilter, maxTime, onlyCookable, favoritesOnly]);

  const modalRecipe = useMemo(
    () => recipes.find((r) => r.id === modalRecipeId) ?? null,
    [recipes, modalRecipeId]
  );

  useEffect(() => {
    if (!modalRecipe) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [modalRecipe, closeModal]);

  const handleToggleFavorite = async (recipe: ScoredRecipe) => {
    setBusyId(recipe.id);
    try {
      const res = await apiFetch<{ message: string }>(`/api/recipes/${recipe.id}/favorite`, {
        method: 'POST',
      });
      await onRefresh();
      onToast?.(`${recipe.name}: ${res.message}`, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddMissing = async (recipe: ScoredRecipe) => {
    const missingReq = recipe.missing_ingredients.filter((m) => !m.is_optional);
    const list = missingReq.length > 0 ? missingReq : recipe.missing_ingredients;
    if (list.length === 0) {
      onToast?.(`You already have all ingredients for ${recipe.name}.`, 'info');
      return;
    }
    setBusyId(recipe.id);
    try {
      const res = await apiFetch<{ message: string; warnings: string[] }>('/api/shopping/missing', {
        method: 'POST',
        body: JSON.stringify({ ingredients: list }),
      });
      const detail = res.warnings.length > 0 ? ` (${res.warnings[0]})` : '';
      onToast?.(`${res.message}${detail}`, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not update shopping list.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCookRecipe = async (recipe: ScoredRecipe) => {
    setBusyId(recipe.id);
    try {
      const res = await apiFetch<{ message: string; deducted: string[] }>(`/api/recipes/${recipe.id}/cook`, {
        method: 'POST',
      });
      await onRefresh();
      const summary = res.deducted.length > 0 ? ` · ${res.deducted.slice(0, 3).join(', ')}` : '';
      onToast?.(`${res.message}${summary}`, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not record meal.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAskAssistant = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q) return;
    setQuestion(q);
    setAsking(true);
    try {
      const res = await apiFetch<{ answer: string; recipes: ScoredRecipe[] }>('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      setAssistantAnswer(res.answer);
      setAssistantRecipes(res.recipes);
    } catch (err) {
      setAssistantAnswer(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111815] tracking-tight">Recipe Finder</h1>
          <p className="text-sm text-[#6B7270]">
            Ranked against your live, non-expired pantry (50% match · 30% expiry urgency · 20% dietary fit).
          </p>
        </div>
        <div className="flex rounded-xl border border-[#E4E8E5] bg-white p-1 self-start shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab('browse')}
            className={`ft-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              activeTab === 'browse' ? 'bg-[#183B37] text-white' : 'text-[#6B7270] hover:text-[#111815]'
            }`}
          >
            <ChefHat className="h-3.5 w-3.5" />
            <span>Browse Recipes ({filteredRecipes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('assistant')}
            className={`ft-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              activeTab === 'assistant' ? 'bg-[#183B37] text-white' : 'text-[#6B7270] hover:text-[#111815]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Kitchen Assistant</span>
          </button>
        </div>
      </div>

      {activeTab === 'assistant' ? (
        <div className="ft-card p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#111815] flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#183B37]" />
              <span>Pantry Cooking Assistant</span>
            </h2>
            <p className="text-xs text-[#6B7270] mt-1">
              Answers using only your non-expired inventory and verified recipe catalog — works completely offline.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              'What can I cook today?',
              'Which items should I consume first?',
              'Suggest a healthy dinner with my stock',
              'What ingredients are missing for Homestyle Palak Paneer?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => handleAskAssistant(prompt)}
                className="ft-btn rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-1.5 text-xs font-medium text-[#111815] hover:bg-[#DDF7CB] hover:text-[#183B37] cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskAssistant();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about your pantry, urgent items, or meal ideas..."
              className="flex-1 rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
            />
            <button
              type="submit"
              disabled={asking}
              className="ft-btn inline-flex items-center gap-1.5 rounded-xl bg-[#183B37] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{asking ? 'Checking...' : 'Ask'}</span>
            </button>
          </form>

          {assistantAnswer && (
            <div className="rounded-xl border border-[#E4E8E5] bg-[#F4F6F4] p-4 space-y-3">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#111815]">
                {assistantAnswer}
              </pre>
              {assistantRecipes.length > 0 && (
                <div className="pt-2 border-t border-[#E4E8E5] flex flex-wrap gap-2">
                  {assistantRecipes.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setModalRecipeId(r.id);
                        setActiveTab('browse');
                      }}
                      className="ft-btn rounded-lg bg-white border border-[#DDE3DF] px-3 py-1.5 text-xs font-semibold text-[#183B37] hover:bg-[#DDF7CB] cursor-pointer"
                    >
                      View {r.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter Bar */}
          <div className="ft-card p-4 space-y-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {MEAL_TYPE_TABS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMealType(m)}
                  className={`ft-btn rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    mealType === m
                      ? 'bg-[#183B37] text-white'
                      : 'bg-[#ECEFED] text-[#111815] hover:bg-[#DDF7CB] hover:text-[#183B37]'
                  }`}
                >
                  {m === 'All' ? 'All Meals' : m}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-[#6B7270] absolute left-3 top-2.5" />
                <input
                  type="text"
                  aria-label="Search recipes"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search recipe or ingredient..."
                  className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] pl-9 pr-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter recipe category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter dietary preference"
                value={dietFilter}
                onChange={(e) => setDietFilter(e.target.value)}
                className="rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
              >
                <option value="User Preference">My Dietary Preference</option>
                <option value="All">All Diets</option>
                {DIETARY_PREFERENCES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label="Maximum cooking time"
                value={maxTime}
                onChange={(e) => setMaxTime(Number(e.target.value))}
                className="rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
              >
                <option value={120}>Any Time (up to 120 min)</option>
                <option value={15}>Quick (≤ 15 min)</option>
                <option value={30}>Under 30 min</option>
                <option value={45}>Under 45 min</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-0.5 text-xs text-[#6B7270]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyCookable}
                  onChange={(e) => setOnlyCookable(e.target.checked)}
                />
                <span>100% Cookable with Current Inventory</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={favoritesOnly}
                  onChange={(e) => setFavoritesOnly(e.target.checked)}
                />
                <span>Saved Favourites Only</span>
              </label>
            </div>
          </div>

          {/* Visual Recipe Grid */}
          {filteredRecipes.length === 0 ? (
            <div className="ft-card p-10 text-center space-y-2">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDF7CB] text-[#183B37]">
                <Utensils className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[#111815]">No recipes match your current filters</p>
              <p className="text-xs text-[#6B7270]">
                Clear search or relax dietary, meal-type, or time filters to view more dishes.
              </p>
            </div>
          ) : (
            <div className="ft-stagger grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredRecipes.map((rec) => {
                const isBusy = busyId === rec.id;
                return (
                  <article
                    key={rec.id}
                    className="ft-card ft-card-interactive overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative aspect-[16/10] bg-[#ECEFED] overflow-hidden">
                        <img
                          src={resolveRecipeImageUrl(rec)}
                          alt={rec.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = generateRecipeSvgDataUri(rec);
                          }}
                          className="ft-card-img h-full w-full object-cover"
                        />
                        <div className="absolute top-3 left-3 rounded-lg bg-[#DDF7CB]/95 backdrop-blur-xs px-2.5 py-1 text-[11px] font-bold text-[#183B37] shadow-xs tabular-nums">
                          {rec.ingredient_match_pct}% match · Score {rec.recommendation_score}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleFavorite(rec)}
                          aria-label={
                            rec.is_favorite
                              ? `Remove ${rec.name} from favourites`
                              : `Save ${rec.name} to favourites`
                          }
                          className={`ft-btn absolute top-3 right-3 h-8 w-8 rounded-full flex items-center justify-center shadow-xs cursor-pointer ${
                            rec.is_favorite
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-white/95 text-[#6B7270] hover:text-[#183B37]'
                          }`}
                        >
                          <Heart className={`h-4 w-4 ${rec.is_favorite ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <div className="p-5 space-y-3">
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#949C99]">
                            {rec.category} · {rec.dietary_category}
                          </div>
                          <h2 className="text-base font-bold text-[#111815] mt-0.5 leading-snug">
                            {rec.name}
                          </h2>
                        </div>

                        <p className="text-xs text-[#6B7270] leading-relaxed line-clamp-2">
                          {rec.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B7270]">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3.5 w-3.5 text-[#183B37]" />
                            {rec.cooking_time} min
                          </span>
                          <span>·</span>
                          <span>{rec.difficulty}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Flame className="h-3.5 w-3.5 text-[#4A8B82]" />
                            {rec.calories_est} kcal
                          </span>
                        </div>

                        {(() => {
                          const urgentList = Array.isArray(rec.urgent_ingredients) ? rec.urgent_ingredients : [];
                          const safeUrgent = urgentList.filter((u) => (u?.days_remaining ?? -1) >= 0);
                          return safeUrgent.length > 0 ? (
                            <div className="rounded-lg border border-[#92400E]/20 bg-[#FEF3C7] px-3 py-2 text-[11px] text-[#92400E]">
                              <strong>Uses expiring:</strong>{' '}
                              {safeUrgent
                                .map((u) => `${u.ingredient_name} (${u.countdown_text})`)
                                .join(', ')}
                            </div>
                          ) : null;
                        })()}

                        {(() => {
                          const availCount = Array.isArray(rec.available_ingredients)
                            ? rec.available_ingredients.length
                            : 0;
                          const missingCount = Array.isArray(rec.missing_ingredients)
                            ? rec.missing_ingredients.length
                            : 0;
                          return (
                            <div className="flex items-center justify-between text-xs pt-1 border-t border-[#E4E8E5]">
                              <span className="text-[#183B37] font-semibold tabular-nums">
                                {availCount} in pantry
                              </span>
                              <span
                                className={`font-medium tabular-nums ${
                                  missingCount === 0 ? 'text-[#183B37]' : 'text-[#6B7270]'
                                }`}
                              >
                                {missingCount === 0 ? 'Ready to cook' : `${missingCount} missing`}
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="px-5 py-3.5 border-t border-[#E4E8E5] bg-[#F4F6F4] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setModalRecipeId(rec.id)}
                        className="ft-btn rounded-lg border border-[#DDE3DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
                      >
                        View Recipe
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleCookRecipe(rec)}
                        className="ft-btn inline-flex items-center gap-1.5 rounded-lg bg-[#183B37] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
                      >
                        <ChefHat className="h-3.5 w-3.5" />
                        <span>{isBusy ? 'Cooking...' : 'Cook This Recipe'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Smooth Recipe Detail Modal (Portaled to body so page transforms never shift positioning) */}
      {modalRecipe &&
        typeof document !== 'undefined' &&
        (() => {
          const safeName = modalRecipe.name || 'Untitled Recipe';
          const safeCategory = modalRecipe.category || 'Home Kitchen';
          const safeDiet = modalRecipe.dietary_category || 'Any';
          const safeDesc = modalRecipe.description || 'Fresh pantry-matched dish.';
          const safeTime = Number.isFinite(modalRecipe.cooking_time) ? modalRecipe.cooking_time : 0;
          const safeDifficulty = modalRecipe.difficulty || 'Easy';
          const safeServings =
            Number.isFinite(modalRecipe.servings) && modalRecipe.servings > 0 ? modalRecipe.servings : 1;
          const safeCalories = Number.isFinite(modalRecipe.calories_est) ? modalRecipe.calories_est : 0;
          const safeMatchPct = Number.isFinite(modalRecipe.ingredient_match_pct)
            ? modalRecipe.ingredient_match_pct
            : 0;
          const safeRecScore = Number.isFinite(modalRecipe.recommendation_score)
            ? modalRecipe.recommendation_score
            : 0;
          const safeUrgScore = Number.isFinite(modalRecipe.expiry_urgency_score)
            ? modalRecipe.expiry_urgency_score
            : 0;
          const safeDietScore = Number.isFinite(modalRecipe.diet_match_score)
            ? modalRecipe.diet_match_score
            : 0;
          const availableIngredients = Array.isArray(modalRecipe.available_ingredients)
            ? modalRecipe.available_ingredients
            : [];
          const missingIngredients = Array.isArray(modalRecipe.missing_ingredients)
            ? modalRecipe.missing_ingredients
            : [];
          const safeUrgent = (
            Array.isArray(modalRecipe.urgent_ingredients) ? modalRecipe.urgent_ingredients : []
          ).filter((u) => (u?.days_remaining ?? -1) >= 0);
          const safeInstructions =
            (modalRecipe.instructions || '').trim() || 'Prepare available ingredients and cook until done.';

          return createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="recipe-detail-title"
              className="ft-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#183B37]/45 backdrop-blur-[2px] p-4"
              onClick={closeModal}
            >
              <div
                className="ft-modal-panel w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden rounded-2xl bg-white border border-[#E4E8E5] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative h-48 sm:h-52 w-full bg-[#ECEFED] shrink-0">
                  <img
                    src={resolveRecipeImageUrl(modalRecipe)}
                    alt={safeName}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = generateRecipeSvgDataUri(modalRecipe);
                    }}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Close recipe dialog"
                    onClick={closeModal}
                    className="ft-btn absolute top-3 right-3 h-9 w-9 rounded-full bg-white/95 text-[#111815] flex items-center justify-center shadow-sm hover:bg-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#949C99]">
                      {safeCategory} · {safeDiet}
                    </div>
                    <h2 id="recipe-detail-title" className="text-xl font-bold text-[#111815] mt-0.5">
                      {safeName}
                    </h2>
                    <p className="text-xs text-[#6B7270] mt-1 leading-relaxed">{safeDesc}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 rounded-xl bg-[#F4F6F4] px-4 py-2.5 text-xs text-[#111815]">
                    <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-[#183B37]" />
                      {safeTime} min
                    </span>
                    <span>Difficulty: {safeDifficulty}</span>
                    <span>
                      {safeServings} {safeServings === 1 ? 'serving' : 'servings'}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Flame className="h-3.5 w-3.5 text-[#4A8B82]" />
                      {safeCalories} kcal
                    </span>
                    <span className="ml-auto font-bold text-[#183B37] tabular-nums">
                      Match {safeMatchPct}% · Score {safeRecScore}
                    </span>
                  </div>

                  {safeUrgent.length > 0 && (
                    <div className="rounded-xl border border-[#92400E]/20 bg-[#FEF3C7] px-4 py-2.5 text-xs text-[#92400E]">
                      <strong>Prioritizes expiring stock:</strong>{' '}
                      {safeUrgent
                        .map((u) => `${u.ingredient_name} (${u.countdown_text || 'soon'})`)
                        .join(', ')}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="rounded-xl bg-[#F4F6F4] p-4 space-y-2">
                      <div className="font-bold text-[#183B37]">
                        Available in Pantry ({availableIngredients.length})
                      </div>
                      {availableIngredients.length === 0 ? (
                        <div className="text-[#6B7270]">No matching ingredients found in pantry yet.</div>
                      ) : (
                        <ul className="space-y-1.5 text-[#111815]">
                          {availableIngredients.map((a, idx) => (
                            <li key={`${a.ingredient_name}-${idx}`} className="flex items-start gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#183B37] shrink-0 mt-0.5" />
                              <span>
                                <strong>{a.ingredient_name}</strong> — {a.available_qty} {a.available_unit} (
                                {a.countdown_text || 'Fresh'})
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#F4F6F4] p-4 space-y-2">
                      <div className="font-bold text-[#991B1B]">
                        Missing Ingredients ({missingIngredients.length})
                      </div>
                      {missingIngredients.length === 0 ? (
                        <div className="text-[#183B37] font-medium">All required ingredients ready!</div>
                      ) : (
                        <ul className="space-y-1.5 text-[#6B7270]">
                          {missingIngredients.map((m, idx) => (
                            <li key={`${m.ingredient_name}-${idx}`}>
                              • {m.ingredient_name} ({m.required_qty} {m.required_unit}
                              {m.is_optional ? ', optional' : ''})
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-[#111815]">Preparation Steps</h3>
                    <p className="whitespace-pre-line text-xs text-[#111815] leading-relaxed rounded-xl border border-[#E4E8E5] bg-[#F4F6F4] p-4">
                      {safeInstructions}
                    </p>
                    <div className="text-[11px] text-[#949C99] tabular-nums">
                      Score breakdown: Match {safeMatchPct}% (50%) · Expiry Urgency {safeUrgScore}% (30%) · Diet Fit{' '}
                      {safeDietScore}% (20%)
                    </div>
                  </div>
                </div>

                <div className="shrink-0 bg-[#F4F6F4] px-6 py-3.5 border-t border-[#E4E8E5] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === modalRecipe.id}
                      onClick={() => handleToggleFavorite(modalRecipe)}
                      className={`ft-btn inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                        modalRecipe.is_favorite
                          ? 'border-[#991B1B]/25 bg-[#FEE2E2] text-[#991B1B]'
                          : 'border-[#DDE3DF] bg-white text-[#111815] hover:bg-[#ECEFED]'
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${modalRecipe.is_favorite ? 'fill-current' : ''}`} />
                      <span>{modalRecipe.is_favorite ? 'Saved Favourite' : 'Save Favourite'}</span>
                    </button>

                    {missingIngredients.length > 0 && (
                      <button
                        type="button"
                        disabled={busyId === modalRecipe.id}
                        onClick={() => handleAddMissing(modalRecipe)}
                        className="ft-btn inline-flex items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" />
                        <span>Add Missing to List</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="ft-btn rounded-xl border border-[#DDE3DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={busyId === modalRecipe.id}
                      onClick={async () => {
                        await handleCookRecipe(modalRecipe);
                        closeModal();
                      }}
                      className="ft-btn inline-flex items-center gap-1.5 rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
                    >
                      <ChefHat className="h-4 w-4" />
                      <span>{busyId === modalRecipe.id ? 'Updating Pantry...' : 'Cook This Recipe'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
