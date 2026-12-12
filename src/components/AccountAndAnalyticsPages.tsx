import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Globe,
  Leaf,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  DIETARY_PREFERENCES,
  DOCUMENTED_ASSUMPTIONS,
  type DashboardKPIs,
  type NotificationItem,
  type UserPreferences,
  type UserProfile,
} from '../lib/freshtrack';
import { DonutChart, SimpleBarChart } from './Charts';
import { ConfirmModal } from './UiPrimitives';

interface AnalyticsResponse {
  kpis: DashboardKPIs;
  category_distribution: Array<{ category: string; count: number }>;
  expiry_breakdown: Array<{ status: string; count: number }>;
  weekly_series: Array<{ date: string; consumed_kg: number; discarded_kg: number }>;
  category_consumption: Array<{ category: string; consumed_kg: number; discarded_kg: number }>;
  monthly_trend: Array<{ month: string; consumed_kg: number; discarded_kg: number }>;
  audit_log: Array<{
    id: number;
    food_name: string;
    category: string;
    quantity: number;
    unit: string;
    estimated_weight_kg: number;
    action: string;
    action_date: string;
    notes: string;
  }>;
}

const EXPIRY_COLORS: Record<string, string> = {
  Expired: '#991B1B',
  'Expires Today': '#92400E',
  Urgent: '#D97706',
  Warning: '#4A8B82',
  Safe: '#92DE64',
};

/* ---------------- FOOD WASTE ANALYTICS ---------------- */
export const AnalyticsPage: React.FC<{ currencySymbol: string }> = ({ currencySymbol }) => {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<AnalyticsResponse>('/api/analytics')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-72 rounded-xl ft-skeleton" />
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 rounded-2xl ft-skeleton" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-2xl ft-skeleton" />
          <div className="h-72 rounded-2xl ft-skeleton" />
        </div>
      </div>
    );
  }

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#111815] tracking-tight">
          Food Waste &amp; Sustainability Analytics
        </h1>
        <p className="text-sm text-[#6B7270]">
          Real metrics computed strictly from your logged pantry consumption, cooking, and discard events.
        </p>
      </div>

      {/* Sustainability Impact KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#6B7270]">Consumption Rate</div>
          <div className="mt-1 text-2xl font-bold text-[#111815] tabular-nums">
            {kpis.consumption_efficiency_pct.toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-[#949C99]">Consumed vs total logged</div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#6B7270]">Food Consumed</div>
          <div className="mt-1 text-2xl font-bold text-[#111815] tabular-nums">
            {kpis.consumed_kg_estimate.toFixed(2)} kg
          </div>
          <div className="mt-1 text-[11px] text-[#949C99]">{kpis.items_consumed_count} logged actions</div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#6B7270]">Food Discarded</div>
          <div className="mt-1 text-2xl font-bold text-[#991B1B] tabular-nums">
            {kpis.discarded_kg_estimate.toFixed(2)} kg
          </div>
          <div className="mt-1 text-[11px] text-[#949C99]">{kpis.items_discarded_count} logged actions</div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#6B7270]">CO2e Avoided (Est.)</div>
          <div className="mt-1 text-2xl font-bold text-[#183B37] tabular-nums">
            {kpis.co2_avoided_kg_estimate.toFixed(1)} kg
          </div>
          <div className="mt-1 text-[11px] text-[#949C99]">SDG 13 benchmark</div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#6B7270]">Water Saved (Est.)</div>
          <div className="mt-1 text-2xl font-bold text-[#183B37] tabular-nums">
            {kpis.water_saved_litres_estimate.toLocaleString()} L
          </div>
          <div className="mt-1 text-[11px] text-[#949C99]">Virtual footprint</div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#6B7270]">Value Preserved (Est.)</div>
          <div className="mt-1 text-2xl font-bold text-[#111815] tabular-nums">
            {currencySymbol}
            {kpis.savings_currency_estimate.toFixed(0)}
          </div>
          <div className="mt-1 text-[11px] text-[#949C99]">Mixed grocery estimate</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="ft-card p-5">
          <h2 className="text-sm font-bold text-[#111815] mb-4">Weekly Consumption vs. Waste (Last 7 Days)</h2>
          <SimpleBarChart
            data={data.weekly_series.map((w) => ({
              label: w.date,
              value: w.consumed_kg,
              secondary: w.discarded_kg,
            }))}
            primaryLabel="Consumed (kg)"
            secondaryLabel="Discarded (kg)"
            primaryColor="#92DE64"
            secondaryColor="#991B1B"
            unit=" kg"
          />
        </div>

        <div className="ft-card p-5">
          <h2 className="text-sm font-bold text-[#111815] mb-4">Active Pantry Expiry Breakdown</h2>
          <DonutChart
            data={data.expiry_breakdown.map((e) => ({
              label: e.status,
              value: e.count,
              color: EXPIRY_COLORS[e.status] || '#183B37',
            }))}
            centerLabel="Active Items"
          />
        </div>

        <div className="ft-card p-5">
          <h2 className="text-sm font-bold text-[#111815] mb-4">Consumed vs. Discarded by Category</h2>
          <SimpleBarChart
            data={data.category_consumption.map((c) => ({
              label: c.category,
              value: c.consumed_kg,
              secondary: c.discarded_kg,
            }))}
            primaryLabel="Consumed (kg)"
            secondaryLabel="Discarded (kg)"
            primaryColor="#92DE64"
            secondaryColor="#991B1B"
            unit=" kg"
          />
        </div>

        <div className="ft-card p-5">
          <h2 className="text-sm font-bold text-[#111815] mb-4">Monthly Consumption Trend</h2>
          <SimpleBarChart
            data={data.monthly_trend.map((m) => ({
              label: m.month,
              value: m.consumed_kg,
              secondary: m.discarded_kg,
            }))}
            primaryLabel="Consumed (kg)"
            secondaryLabel="Discarded (kg)"
            primaryColor="#4A8B82"
            secondaryColor="#991B1B"
            unit=" kg"
          />
        </div>
      </div>

      {/* Methodology Assumptions */}
      <div className="ft-card p-5 space-y-2">
        <h2 className="text-sm font-bold text-[#111815]">Estimation Methodology &amp; Transparency</h2>
        <ul className="list-disc pl-5 text-xs text-[#6B7270] space-y-1">
          {DOCUMENTED_ASSUMPTIONS.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>

      {/* Audit Log */}
      <div className="ft-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#111815]">Recent Activity Log</h2>
        {data.audit_log.length === 0 ? (
          <p className="text-xs text-[#6B7270]">
            No consumption or cooking events recorded yet. Cook a recipe or consume an item to populate history.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E8E5] text-[#6B7270]">
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 pr-3 font-semibold">Food Item</th>
                  <th className="py-2 pr-3 font-semibold">Action</th>
                  <th className="py-2 pr-3 font-semibold">Quantity</th>
                  <th className="py-2 pr-3 font-semibold">Est. Weight</th>
                  <th className="py-2 font-semibold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E8E5]">
                {data.audit_log.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F4F6F4]">
                    <td className="py-2.5 pr-3 tabular-nums text-[#6B7270]">{row.action_date}</td>
                    <td className="py-2.5 pr-3 font-semibold text-[#111815]">{row.food_name}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={
                          row.action === 'discarded'
                            ? 'text-[#991B1B] font-semibold'
                            : 'text-[#183B37] font-semibold'
                        }
                      >
                        {row.action === 'cooked_recipe'
                          ? 'Cooked Recipe'
                          : row.action === 'discarded'
                          ? 'Discarded'
                          : 'Consumed'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-[#111815]">
                      {row.quantity} {row.unit}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-[#111815]">{row.estimated_weight_kg} kg</td>
                    <td className="py-2.5 text-[#6B7270]">{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- NOTIFICATIONS CENTER ---------------- */
export const NotificationsPage: React.FC<{
  onUnreadChange: () => Promise<void>;
  onToast?: (text: string, type?: 'success' | 'error' | 'info') => void;
}> = ({ onUnreadChange, onToast }) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleRefresh = async () => {
    await apiFetch('/api/notifications/sync', { method: 'POST' });
    await loadAlerts();
    await onUnreadChange();
    onToast?.('Notification checks refreshed.', 'info');
  };

  const handleMarkRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    await loadAlerts();
    await onUnreadChange();
    onToast?.('Alert marked as read.', 'info');
  };

  const handleMarkAll = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadAlerts();
    await onUnreadChange();
    onToast?.('All notifications marked as read.', 'success');
  };

  const visible = unreadOnly ? items.filter((n) => n.is_read === 0) : items;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111815] tracking-tight">Notification Center</h1>
          <p className="text-sm text-[#6B7270]">
            Automated expiry, low-stock, and upcoming meal plan reminders generated from your live pantry.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            className="ft-btn inline-flex items-center gap-1.5 rounded-xl border border-[#DDE3DF] bg-white px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Alerts</span>
          </button>
          <button
            type="button"
            onClick={handleMarkAll}
            className="ft-btn inline-flex items-center gap-1.5 rounded-xl bg-[#183B37] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>Mark All Read</span>
          </button>
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-[#6B7270] cursor-pointer">
        <input
          type="checkbox"
          checked={unreadOnly}
          onChange={(e) => setUnreadOnly(e.target.checked)}
        />
        <span>Show unread notifications only</span>
      </label>

      {loading ? (
        <div className="space-y-3">
          <div className="h-16 rounded-2xl ft-skeleton" />
          <div className="h-16 rounded-2xl ft-skeleton" />
        </div>
      ) : visible.length === 0 ? (
        <div className="ft-card p-10 text-center text-sm text-[#6B7270]">
          {unreadOnly ? 'All notifications have been read.' : 'No notifications right now.'}
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => {
            const borderClass =
              n.severity === 'danger'
                ? 'border-l-4 border-l-[#991B1B]'
                : n.severity === 'warning'
                ? 'border-l-4 border-l-[#92400E]'
                : 'border-l-4 border-l-[#183B37]';
            return (
              <div
                key={n.id}
                className={`ft-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${borderClass} ${
                  n.is_read ? 'opacity-65' : ''
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Bell className="h-3.5 w-3.5 text-[#183B37]" />
                    <span className="text-sm font-bold text-[#111815]">{n.title}</span>
                    {!n.is_read && (
                      <span className="rounded bg-[#DDF7CB] px-1.5 py-0.5 text-[10px] font-bold text-[#183B37]">
                        Unread
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6B7270]">{n.message}</p>
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="ft-btn self-start sm:self-center rounded-lg border border-[#DDE3DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] whitespace-nowrap cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ---------------- MY PROFILE ---------------- */
export const ProfilePage: React.FC<{
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}> = ({ user, onUserUpdated }) => {
  const [fullName, setFullName] = useState(user.full_name);
  const [diet, setDiet] = useState(user.dietary_preference);
  const [householdSize, setHouseholdSize] = useState(user.household_size);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      const res = await apiFetch<{ user: UserProfile; message: string }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName,
          dietary_preference: diet,
          household_size: householdSize,
        }),
      });
      onUserUpdated(res.user);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[#111815] tracking-tight">Household Profile</h1>
        <p className="text-sm text-[#6B7270]">
          Customize your kitchen name, dietary profile, and household size.
        </p>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-[#991B1B]/25 bg-[#FEE2E2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
          {errMsg}
        </div>
      )}

      <form onSubmit={handleProfileSave} className="ft-card p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#111815]">
          <UserIcon className="h-4 w-4 text-[#183B37]" />
          <span>Kitchen Details</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-[#111815] mb-1">
              Kitchen / Household Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
            />
          </div>
          <div>
            <label htmlFor="prof-diet" className="block text-xs font-semibold text-[#111815] mb-1">
              Dietary Preference
            </label>
            <select
              id="prof-diet"
              value={diet}
              onChange={(e) => setDiet(e.target.value)}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
            >
              {DIETARY_PREFERENCES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="prof-hh" className="block text-xs font-semibold text-[#111815] mb-1">
              Household Size
            </label>
            <input
              id="prof-hh"
              type="number"
              min={1}
              max={20}
              value={householdSize}
              onChange={(e) => setHouseholdSize(Number(e.target.value))}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
            />
          </div>
        </div>
        <button
          type="submit"
          className="ft-btn rounded-xl bg-[#183B37] px-5 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
        >
          Update Profile
        </button>
      </form>
    </div>
  );
};

/* ---------------- SETTINGS ---------------- */
export const SettingsPage: React.FC<{
  preferences: UserPreferences;
  onUpdated: () => Promise<void>;
  onToast?: (text: string, type?: 'success' | 'error' | 'info') => void;
  onLoadSample?: () => Promise<void>;
  onResetSample?: () => Promise<void>;
  onClearInventory?: () => Promise<void>;
}> = ({
  preferences,
  onUpdated,
  onToast,
  onLoadSample,
  onResetSample,
  onClearInventory,
}) => {
  const [form, setForm] = useState<UserPreferences>(preferences);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    setForm(preferences);
  }, [preferences]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/preferences', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await onUpdated();
      onToast?.(res.message, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Save failed.', 'error');
    }
  };

  const handleImportSample = async () => {
    if (onLoadSample) {
      await onLoadSample();
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/import-sample', {
        method: 'POST',
      });
      await onUpdated();
      onToast?.(res.message, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to import sample items.', 'error');
    }
  };

  const handleReset = async () => {
    if (onResetSample) {
      await onResetSample();
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/reset-sample', {
        method: 'POST',
      });
      await onUpdated();
      onToast?.(res.message, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to reset sample items.', 'error');
    }
  };

  const handleClear = async () => {
    if (onClearInventory) {
      await onClearInventory();
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/clear', {
        method: 'POST',
      });
      await onUpdated();
      onToast?.(res.message, 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to clear inventory.', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[#111815] tracking-tight">Kitchen Settings</h1>
        <p className="text-sm text-[#6B7270]">
          Configure alert lead times, low-stock thresholds, dietary rules, and notification toggles.
        </p>
      </div>

      <form onSubmit={handleSave} className="ft-card p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-diet" className="block text-xs font-semibold text-[#111815] mb-1">
              Default Dietary Filter
            </label>
            <select
              id="set-diet"
              value={form.dietary_preference}
              onChange={(e) => setForm({ ...form, dietary_preference: e.target.value })}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
            >
              {DIETARY_PREFERENCES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="set-currency" className="block text-xs font-semibold text-[#111815] mb-1">
              Currency Symbol
            </label>
            <input
              id="set-currency"
              type="text"
              maxLength={4}
              value={form.currency_symbol}
              onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
            />
          </div>
          <div>
            <label htmlFor="set-alert-days" className="block text-xs font-semibold text-[#111815] mb-1">
              Expiry Warning Window (Days Before)
            </label>
            <input
              id="set-alert-days"
              type="number"
              min={1}
              max={14}
              value={form.alert_days_before}
              onChange={(e) => setForm({ ...form, alert_days_before: Number(e.target.value) })}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
            />
          </div>
          <div>
            <label htmlFor="set-low-stock" className="block text-xs font-semibold text-[#111815] mb-1">
              Low-Stock Threshold (pieces/kg/L)
            </label>
            <input
              id="set-low-stock"
              type="number"
              min={0.2}
              step={0.2}
              value={form.low_stock_threshold}
              onChange={(e) => setForm({ ...form, low_stock_threshold: Number(e.target.value) })}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="set-allergies" className="block text-xs font-semibold text-[#111815] mb-1">
            Allergies / Ingredients to Flag
          </label>
          <input
            id="set-allergies"
            type="text"
            value={form.allergies}
            onChange={(e) => setForm({ ...form, allergies: e.target.value })}
            placeholder="e.g., Peanuts, Shellfish"
            className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-sm text-[#111815]"
          />
        </div>

        <div className="space-y-2 pt-2">
          <div className="text-xs font-bold text-[#111815]">Notification Rules</div>
          {(
            [
              ['notify_expiring_today', 'Alert when items reach expiry today'],
              ['notify_expiring_tomorrow', 'Alert one day before expiry'],
              ['notify_expired', 'Alert when items pass their recorded date'],
              ['notify_low_inventory', 'Alert on low-stock pantry items'],
              ['notify_meal_plans', 'Remind about upcoming planned meals'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-xs text-[#6B7270] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form[key])}
                onChange={(e) => setForm({ ...form, [key]: e.target.checked ? 1 : 0 })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <button
          type="submit"
          className="ft-btn rounded-xl bg-[#183B37] px-5 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
        >
          Save Settings
        </button>
      </form>

      <div className="ft-card p-6 space-y-3">
        <h2 className="text-sm font-bold text-[#111815]">Sample Groceries &amp; Inventory Reset</h2>
        <p className="text-xs text-[#6B7270]">
          Load the 16 realistic starter groceries across every expiry window, reset your inventory back to the starter pack, or clear active items to start from scratch.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleImportSample}
            className="ft-btn rounded-xl border border-[#DDE3DF] bg-white px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
          >
            Load Sample Groceries
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="ft-btn rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-[#DDE3DF] cursor-pointer"
          >
            Reset Sample Inventory
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="ft-btn rounded-xl border border-[#991B1B]/20 bg-[#FEE2E2] px-4 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FECACA] cursor-pointer"
          >
            Clear Active Inventory
          </button>
        </div>
      </div>

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear active pantry inventory?"
        description="This removes all active food items from your kitchen inventory so you can start fresh or reload sample groceries anytime."
        confirmLabel="Clear Inventory"
        onConfirm={() => {
          setConfirmClearOpen(false);
          void handleClear();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};

/* ---------------- ABOUT FRESHTRACK AI ---------------- */
export const AboutPage: React.FC = () => {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#111815] tracking-tight">About FreshTrack AI</h1>
        <p className="text-sm text-[#6B7270]">Track Smarter. Cook Better. Waste Less.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="ft-card p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#111815]">
            <Globe className="h-4 w-4 text-[#183B37]" />
            <span>UN SDG 12</span>
          </div>
          <p className="text-xs text-[#6B7270] leading-relaxed">
            <strong>Responsible Consumption &amp; Production:</strong> Helps households cut avoidable food waste at the kitchen level through proactive expiry visibility.
          </p>
        </div>
        <div className="ft-card p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#111815]">
            <Leaf className="h-4 w-4 text-[#183B37]" />
            <span>UN SDG 2 &amp; SDG 13</span>
          </div>
          <p className="text-xs text-[#6B7270] leading-relaxed">
            <strong>Zero Hunger &amp; Climate Action:</strong> Reducing household spoilage lowers food-system methane emissions and preserves household grocery budgets.
          </p>
        </div>
        <div className="ft-card p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#111815]">
            <ShieldCheck className="h-4 w-4 text-[#183B37]" />
            <span>Food Safety First</span>
          </div>
          <p className="text-xs text-[#6B7270] leading-relaxed">
            Strictly distinguishes safety-critical <strong>Use-By</strong> dates from quality-focused <strong>Best-Before</strong> dates and excludes expired items from recipe recommendations.
          </p>
        </div>
      </div>

      <div className="ft-card p-6 space-y-3">
        <h2 className="text-base font-bold text-[#111815]">How Recipe Recommendations Work</h2>
        <p className="text-xs text-[#6B7270] leading-relaxed">
          Every recipe in the 65-recipe catalog is ranked dynamically against your private, non-expired pantry using a transparent weighted score:
        </p>
        <ul className="list-disc pl-5 text-xs text-[#6B7270] space-y-1">
          <li>
            <strong>50% Ingredient Match:</strong> Measures how many required ingredients are currently available in sufficient quantity.
          </li>
          <li>
            <strong>30% Expiry Urgency:</strong> Prioritizes dishes that rescue ingredients expiring today, tomorrow, or within 3 days.
          </li>
          <li>
            <strong>20% Dietary Compatibility:</strong> Matches recipes against your saved Vegan, Vegetarian, Eggetarian, or Non-Vegetarian preference.
          </li>
        </ul>
      </div>
    </div>
  );
};
