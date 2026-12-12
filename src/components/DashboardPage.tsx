import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  ChefHat,
  Clock,
  Leaf,
  Package,
  Plus,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  DashboardKPIs,
  FoodItem,
  NotificationItem,
  ScoredRecipe,
  UserProfile,
} from '../lib/freshtrack';
import { DonutChart, SimpleBarChart } from './Charts';

import { ConfirmModal } from './UiPrimitives';

interface DashboardPageProps {
  user: UserProfile;
  kpis: DashboardKPIs;
  activeItems: FoodItem[];
  recommendedRecipes: ScoredRecipe[];
  unreadAlerts: number;
  onNavigate: (page: string, recipeId?: number) => void;
  onConsumeItem: (item: FoodItem) => Promise<void>;
  onLoadSample?: () => Promise<void>;
  onResetSample?: () => Promise<void>;
  onClearInventory?: () => Promise<void>;
  onRefreshNotifications: () => Promise<void>;
}

const EXPIRY_COLORS: Record<string, string> = {
  Expired: '#991B1B',
  'Expires Today': '#92400E',
  Urgent: '#D97706',
  Warning: '#4A8B82',
  Safe: '#92DE64',
};

function useCountUp(target: number, durationMs = 420): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || currentRef.current === target) {
      setDisplay(target);
      currentRef.current = target;
      return;
    }

    const startVal = currentRef.current;
    const startTime = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = startVal + (target - startVal) * eased;
      currentRef.current = nextVal;
      setDisplay(nextVal);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return display;
}

function getTimeGreeting(name: string): string {
  const hour = new Date().getHours();
  const base = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const clean = name && name !== 'My Kitchen' ? `, ${name.split(' ')[0]}` : '';
  return `${base}${clean}`;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  user,
  kpis,
  activeItems,
  recommendedRecipes,
  unreadAlerts,
  onNavigate,
  onConsumeItem,
  onLoadSample,
  onResetSample,
  onClearInventory,
  onRefreshNotifications,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifItems, setNotifItems] = useState<NotificationItem[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // Animated KPI readouts
  const animTotal = Math.round(useCountUp(kpis.total_food_items));
  const animToday = Math.round(useCountUp(kpis.expiring_today));
  const animSoon = Math.round(useCountUp(kpis.expiring_within_3_days));
  const animExpired = Math.round(useCountUp(kpis.expired_items));
  const animConsumed = Math.round(useCountUp(kpis.items_consumed_count));
  const animAvoided = useCountUp(kpis.waste_avoided_kg_estimate);

  useEffect(() => {
    if (!notifOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [notifOpen]);

  const toggleNotifications = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next) {
      setNotifLoading(true);
      try {
        const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
        setNotifItems(res.notifications.slice(0, 6));
      } finally {
        setNotifLoading(false);
      }
    }
  };

  const handleMarkAllPopover = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifItems((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    await onRefreshNotifications();
  };

  // Real data aggregations
  const catMap = new Map<string, number>();
  const statusMap = new Map<string, number>();
  const locMap = new Map<string, number>();
  for (const it of activeItems) {
    catMap.set(it.category, (catMap.get(it.category) ?? 0) + 1);
    statusMap.set(it.expiry_status, (statusMap.get(it.expiry_status) ?? 0) + 1);
    locMap.set(it.storage_location, (locMap.get(it.storage_location) ?? 0) + 1);
  }

  const categoryBars = Array.from(catMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value }));

  const expirySlices = ['Expired', 'Expires Today', 'Urgent', 'Warning', 'Safe']
    .filter((s) => (statusMap.get(s) ?? 0) > 0)
    .map((s) => ({
      label: s,
      value: statusMap.get(s) ?? 0,
      color: EXPIRY_COLORS[s] || '#183B37',
    }));

  const locationBars = Array.from(locMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value }));

  const upcomingItems = activeItems.filter((i) => i.days_remaining <= 5).slice(0, 6);
  const nonExpiredItems = activeItems.filter(
    (i) => i.days_remaining >= 0 && i.safe_for_recipe && i.expiry_status !== 'Expired'
  );
  const recentItems = [...activeItems]
    .sort((a, b) => b.date_added.localeCompare(a.date_added) || b.id - a.id)
    .slice(0, 4);

  const kpiCards = [
    {
      label: 'Total Food Items',
      value: String(animTotal),
      sub: 'Active pantry items',
      color: '#111815',
      featured: true,
      positivePill: false,
      icon: Package,
      targetPage: 'My Food Inventory',
    },
    {
      label: 'Expiring Today',
      value: String(animToday),
      sub: 'Use today if safe',
      color: kpis.expiring_today > 0 ? '#92400E' : '#111815',
      featured: false,
      positivePill: false,
      icon: Clock,
      targetPage: 'Expiry Tracker',
    },
    {
      label: 'Expiring Soon',
      value: String(animSoon),
      sub: 'Within 3 days',
      color: kpis.expiring_within_3_days > 0 ? '#92400E' : '#111815',
      featured: false,
      positivePill: false,
      icon: AlertTriangle,
      targetPage: 'Expiry Tracker',
    },
    {
      label: 'Expired Items',
      value: String(animExpired),
      sub: 'Safety check needed',
      color: kpis.expired_items > 0 ? '#991B1B' : '#111815',
      featured: false,
      positivePill: false,
      icon: ShieldAlert,
      targetPage: 'Expiry Tracker',
    },
    {
      label: 'Items Consumed',
      value: String(animConsumed),
      sub: `${kpis.consumed_kg_estimate.toFixed(1)} kg tracked`,
      color: '#111815',
      featured: false,
      positivePill: true,
      icon: CheckCircle2,
      targetPage: 'Food Waste Analytics',
    },
    {
      label: 'Food Waste Avoided',
      value: `${animAvoided.toFixed(1)} kg`,
      sub: `~${kpis.co2_avoided_kg_estimate.toFixed(1)} kg CO2e est.`,
      color: '#111815',
      featured: false,
      positivePill: true,
      icon: Leaf,
      targetPage: 'Food Waste Analytics',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Greeting Header + Notification Popover */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111815]">
            {getTimeGreeting(user.full_name)}
          </h1>
          <p className="text-sm text-[#6B7270] mt-0.5">
            Here&apos;s what&apos;s happening in your kitchen today · {todayFormatted}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onLoadSample && (
            <button
              type="button"
              onClick={onLoadSample}
              className="ft-btn inline-flex items-center gap-1.5 rounded-xl border border-[#DDE3DF] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#183B37]" />
              <span>Load Sample Groceries</span>
            </button>
          )}
          {activeItems.length > 0 && onResetSample && (
            <button
              type="button"
              onClick={onResetSample}
              className="ft-btn inline-flex items-center gap-1.5 rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#DDE3DF] whitespace-nowrap cursor-pointer"
            >
              <span>Reset Sample</span>
            </button>
          )}
          {activeItems.length > 0 && onClearInventory && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="ft-btn inline-flex items-center gap-1.5 rounded-xl border border-[#991B1B]/20 bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FECACA] whitespace-nowrap cursor-pointer"
            >
              <span>Clear Inventory</span>
            </button>
          )}

          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              aria-expanded={notifOpen}
              aria-label="Open notifications popover"
              onClick={toggleNotifications}
              className="ft-btn inline-flex items-center gap-2 rounded-xl border border-[#DDE3DF] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] whitespace-nowrap cursor-pointer"
            >
              <Bell className="h-4 w-4 text-[#183B37]" />
              <span>{unreadAlerts > 0 ? `Alerts (${unreadAlerts})` : 'Notifications'}</span>
              {unreadAlerts > 0 && (
                <span className="h-2 w-2 rounded-full bg-[#92DE64]" aria-hidden="true" />
              )}
            </button>

            {notifOpen && (
              <div className="ft-popover absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#E4E8E5] bg-white shadow-xl z-30 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-[#E4E8E5] pb-2.5">
                  <span className="text-xs font-bold text-[#111815]">Recent Kitchen Alerts</span>
                  {unreadAlerts > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllPopover}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#183B37] hover:underline cursor-pointer"
                    >
                      <CheckCheck className="h-3 w-3" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                {notifLoading ? (
                  <div className="space-y-2 py-2">
                    <div className="h-10 rounded-lg ft-skeleton" />
                    <div className="h-10 rounded-lg ft-skeleton" />
                  </div>
                ) : notifItems.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#6B7270]">
                    No active kitchen notifications right now.
                  </p>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#E4E8E5]">
                    {notifItems.map((n) => (
                      <div key={n.id} className={`py-2.5 text-xs ${n.is_read ? 'opacity-65' : ''}`}>
                        <div className="flex items-center gap-2 font-semibold text-[#111815]">
                          {!n.is_read && (
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{
                                backgroundColor:
                                  n.severity === 'danger'
                                    ? '#991B1B'
                                    : n.severity === 'warning'
                                    ? '#92400E'
                                    : '#183B37',
                              }}
                            />
                          )}
                          <span className="truncate">{n.title}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6B7270] line-clamp-2">{n.message}</p>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onNavigate('Notifications');
                  }}
                  className="ft-btn w-full rounded-lg bg-[#ECEFED] py-2 text-xs font-semibold text-[#111815] hover:bg-[#DDE3DF] cursor-pointer"
                >
                  Open Notification Center
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('Add Food')}
            className="ft-btn inline-flex items-center gap-2 rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Quick Add Food</span>
          </button>
        </div>
      </div>

      {/* 6 Compact Interactive KPI Cards */}
      <div className="ft-stagger grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.targetPage)}
              className={`ft-card-interactive rounded-2xl p-4 text-left cursor-pointer group flex flex-col justify-between min-h-[106px] border ${
                card.featured
                  ? 'bg-gradient-to-br from-[#92DE64] to-[#82D452] border-[#82D452] shadow-sm'
                  : 'ft-card'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5 w-full">
                <span
                  className={`text-[11px] font-semibold leading-tight ${
                    card.featured ? 'text-[#111815]' : 'text-[#6B7270]'
                  }`}
                >
                  {card.label}
                </span>
                <span
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                    card.featured
                      ? 'bg-[#DDF7CB] text-[#183B37]'
                      : card.positivePill
                      ? 'bg-[#DDF7CB] text-[#183B37]'
                      : 'bg-[#ECEFED] text-[#183B37]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
              </div>
              <div
                className="mt-2 text-2xl font-bold tabular-nums tracking-tight"
                style={{ color: card.color }}
              >
                {card.value}
              </div>
              <div
                className={`mt-1 flex items-center justify-between text-[11px] ${
                  card.featured ? 'text-[#111815]/85 font-medium' : 'text-[#949C99]'
                }`}
              >
                <span
                  className={`truncate ${
                    card.positivePill ? 'rounded-md bg-[#92DE64]/35 px-1.5 py-0.5 text-[#111815] font-medium' : ''
                  }`}
                >
                  {card.sub}
                </span>
                <ArrowUpRight
                  className={`h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ${
                    card.featured ? 'text-[#111815]' : 'text-[#183B37]'
                  }`}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="ft-stagger grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="ft-card rounded-2xl p-5">
          <h2 className="text-sm font-bold text-[#111815] mb-4">Expiry Status Overview</h2>
          <DonutChart
            data={expirySlices}
            centerLabel="Active Items"
            emptyText="Add groceries or load sample items to visualize expiry readiness."
          />
        </div>
        <div className="ft-card rounded-2xl p-5">
          <h2 className="text-sm font-bold text-[#111815] mb-4">Category-wise Inventory</h2>
          <SimpleBarChart
            data={categoryBars.slice(0, 6)}
            primaryLabel="Active Items"
            primaryColor="#92DE64"
            emptyText="Category counts appear as soon as you stock your pantry."
          />
        </div>
        <div className="ft-card rounded-2xl p-5">
          <h2 className="text-sm font-bold text-[#111815] mb-4">Storage Distribution</h2>
          <SimpleBarChart
            data={locationBars}
            primaryLabel="Items Stored"
            primaryColor="#4A8B82"
            emptyText="Track refrigerator, freezer, pantry, and shelf items here."
          />
        </div>
      </div>

      {/* Upcoming Expiry + Recommended Recipes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 ft-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#111815]">Upcoming Expiries</h2>
            <button
              type="button"
              onClick={() => onNavigate('Expiry Tracker')}
              className="text-xs font-semibold text-[#183B37] hover:underline cursor-pointer"
            >
              Open Expiry Tracker
            </button>
          </div>
          {upcomingItems.length === 0 ? (
            <div className="py-10 text-center rounded-xl border border-dashed border-[#E4E8E5] bg-[#F4F6F4] px-4">
              <p className="text-xs font-medium text-[#6B7270]">
                No items expiring within the next 5 days. Add groceries to track freshness.
              </p>
            </div>
          ) : (
            <div className="ft-stagger divide-y divide-[#E4E8E5]">
              {upcomingItems.map((it) => (
                <div key={it.id} className="ft-row-item rounded-lg px-1.5 -mx-1.5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#111815] truncate">{it.name}</div>
                    <div className="text-xs text-[#6B7270] flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span className="tabular-nums">{it.quantity} {it.unit}</span>
                      <span aria-hidden="true">·</span>
                      <span>{it.storage_location}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className="font-semibold"
                        style={{ color: EXPIRY_COLORS[it.expiry_status] || '#183B37' }}
                      >
                        {it.countdown_text} ({it.date_type})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onConsumeItem(it)}
                    className="ft-btn inline-flex items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#183B37]" />
                    <span>Mark Used</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 ft-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#111815]">Recommended Recipes Now</h2>
              <button
                type="button"
                onClick={() => onNavigate('Recipe Finder')}
                className="text-xs font-semibold text-[#183B37] hover:underline cursor-pointer"
              >
                Explore All 65 Recipes
              </button>
            </div>
            {nonExpiredItems.length === 0 ? (
              <div className="py-10 text-center rounded-xl border border-dashed border-[#E4E8E5] bg-[#F4F6F4] px-4">
                <p className="text-xs font-medium text-[#6B7270]">
                  Add non-expired ingredients to unlock pantry-matched recipe recommendations.
                </p>
              </div>
            ) : (
              <div className="ft-stagger divide-y divide-[#E4E8E5]">
                {recommendedRecipes.map((rec) => {
                  const safeUrgent = rec.urgent_ingredients.filter((u) => u.days_remaining >= 0);
                  return (
                  <div key={rec.id} className="ft-row-item rounded-lg px-1.5 -mx-1.5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#111815] truncate">{rec.name}</div>
                      <div className="text-xs text-[#6B7270] flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="rounded bg-[#DDF7CB] px-1.5 py-0.5 font-semibold text-[#183B37] tabular-nums">
                          {rec.ingredient_match_pct}% match
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{rec.cooking_time} min</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {safeUrgent.length > 0
                            ? `Prioritizes: ${safeUrgent.map((u) => u.ingredient_name).slice(0, 2).join(', ')}`
                            : rec.dietary_category}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('Recipe Finder', rec.id)}
                      className="ft-btn inline-flex items-center gap-1.5 rounded-lg bg-[#183B37] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#122E2A] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ChefHat className="h-3.5 w-3.5" />
                      <span>Cook</span>
                    </button>
                  </div>
                  );
                })}
              </div>
            )}
          </div>

          {recentItems.length > 0 && (
            <div className="pt-3 border-t border-[#E4E8E5]">
              <div className="text-xs font-semibold text-[#6B7270] mb-1.5">Recently Added</div>
              <div className="grid grid-cols-2 gap-1.5 text-xs text-[#6B7270]">
                {recentItems.map((r) => (
                  <div key={r.id} className="truncate">
                    {r.name} ({r.quantity} {r.unit})
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear active inventory?"
        description="This removes all active items from your pantry so you can start empty or reload the 16 sample groceries anytime."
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
