import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChefHat,
  Clock,
  Info,
  LayoutDashboard,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Settings,
  ShoppingCart,
  User,
  X,
} from 'lucide-react';
import { apiFetch } from './lib/api';
import { resolveAssetBaseUrl } from './lib/foodImages';
import type {
  DashboardKPIs,
  FoodItem,
  ScoredRecipe,
  UserPreferences,
  UserProfile,
} from './lib/freshtrack';
import { DashboardPage } from './components/DashboardPage';
import {
  AddFoodPage,
  ExpiryTrackerPage,
  InventoryPage,
} from './components/InventoryPages';
import { RecipeFinderPage } from './components/RecipeFinderPage';
import { MealPlannerPage } from './components/MealPlannerPage';
import { ShoppingListPage } from './components/ShoppingListPage';
import {
  AboutPage,
  AnalyticsPage,
  NotificationsPage,
  ProfilePage,
  SettingsPage,
} from './components/AccountAndAnalyticsPages';
import { ToastStack, type ToastMessage } from './components/UiPrimitives';

const NAV_ITEMS = [
  { id: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'My Food Inventory', label: 'My Food Inventory', icon: Package },
  { id: 'Add Food', label: 'Add Food', icon: PlusCircle },
  { id: 'Expiry Tracker', label: 'Expiry Tracker', icon: Clock },
  { id: 'Recipe Finder', label: 'Recipe Finder', icon: ChefHat },
  { id: 'Smart Meal Planner', label: 'Smart Meal Planner', icon: CalendarDays },
  { id: 'Shopping List', label: 'Shopping List', icon: ShoppingCart },
  { id: 'Food Waste Analytics', label: 'Food Waste Analytics', icon: BarChart3 },
  { id: 'Notifications', label: 'Notifications', icon: Bell },
  { id: 'My Profile', label: 'My Profile', icon: User },
  { id: 'Settings', label: 'Settings', icon: Settings },
  { id: 'About FreshTrack AI', label: 'About FreshTrack AI', icon: Info },
] as const;

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const [currentPage, setCurrentPage] = useState<string>('Dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);
  const [activeItems, setActiveItems] = useState<FoodItem[]>([]);
  const [scoredRecipes, setScoredRecipes] = useState<ScoredRecipe[]>([]);
  const [recipeSearchPrefill, setRecipeSearchPrefill] = useState('');
  const [recipeFocusId, setRecipeFocusId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    const sessionRes = await apiFetch<{
      authenticated: boolean;
      user: UserProfile | null;
      preferences?: UserPreferences;
      unread_notifications?: number;
    }>('/api/auth/session');

    if (!sessionRes.authenticated || !sessionRes.user) {
      setUser(null);
      return;
    }

    const [dashRes, recRes] = await Promise.all([
      apiFetch<{
        kpis: DashboardKPIs;
        active_items: FoodItem[];
        recommended_recipes: ScoredRecipe[];
      }>('/api/dashboard'),
      apiFetch<{ recipes: ScoredRecipe[] }>('/api/recipes'),
    ]);
    setUser(sessionRes.user);
    if (sessionRes.preferences) setPreferences(sessionRes.preferences);
    setUnreadCount(sessionRes.unread_notifications ?? 0);
    setKpis(dashRes.kpis);
    setActiveItems(dashRes.active_items);
    setScoredRecipes(recRes.recipes);
  }, []);

  useEffect(() => {
    loadWorkspaceData()
      .catch(() => setUser(null))
      .finally(() => setAuthChecking(false));
  }, [loadWorkspaceData]);

  const handleLoadSample = async () => {
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/import-sample', {
        method: 'POST',
      });
      await loadWorkspaceData();
      pushToast(res.message, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load sample groceries.', 'error');
    }
  };

  const handleResetSample = async () => {
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/reset-sample', {
        method: 'POST',
      });
      await loadWorkspaceData();
      pushToast(res.message, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to reset sample groceries.', 'error');
    }
  };

  const handleClearInventory = async () => {
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/clear', {
        method: 'POST',
      });
      await loadWorkspaceData();
      pushToast(res.message, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to clear inventory.', 'error');
    }
  };

  const handleNavigate = (page: string, param?: string | number) => {
    if (page === 'Recipe Finder') {
      if (typeof param === 'string') {
        setRecipeSearchPrefill(param);
        setRecipeFocusId(null);
      } else if (typeof param === 'number') {
        setRecipeFocusId(param);
        setRecipeSearchPrefill('');
      } else {
        setRecipeSearchPrefill('');
        setRecipeFocusId(null);
      }
    } else {
      setRecipeFocusId(null);
    }
    setCurrentPage(page);
    setMobileMenuOpen(false);
  };

  const handleQuickConsume = async (item: FoodItem) => {
    const res = await apiFetch<{ message: string }>(`/api/inventory/${item.id}/consume`, {
      method: 'POST',
      body: JSON.stringify({ amount: item.quantity, action: 'consumed' }),
    });
    await loadWorkspaceData();
    pushToast(res.message, 'success');
  };

  if (authChecking || !user) {
    return (
      <div className="min-h-screen bg-[#F4F6F4] p-8 max-w-6xl mx-auto space-y-6">
        <div className="h-9 w-56 rounded-xl ft-skeleton" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-28 rounded-2xl ft-skeleton" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="h-64 rounded-2xl ft-skeleton" />
          <div className="h-64 rounded-2xl ft-skeleton" />
          <div className="h-64 rounded-2xl ft-skeleton" />
        </div>
      </div>
    );
  }

  const currencySymbol = preferences?.currency_symbol || '₹';

  return (
    <div className="min-h-screen bg-[#F4F6F4] text-[#111815] flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden bg-[#FFFFFF] text-[#111815] border-b border-[#E4E8E5] px-4 py-3 flex items-center justify-between sticky top-0 z-30 shadow-xs">
        <div className="flex items-center gap-2.5">
          <img
            src={resolveAssetBaseUrl('src/assets/images/freshtrack_logo_1796991357521.jpg')}
            alt="FreshTrack AI"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover border border-[#E4E8E5]"
          />
          <span className="font-bold text-base text-[#111815]">FreshTrack AI</span>
        </div>
        <button
          type="button"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="ft-btn rounded-lg p-1.5 text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Collapsible Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-0 top-[56px] z-20 flex' : 'hidden'
        } lg:flex lg:sticky lg:top-0 lg:h-screen shrink-0 bg-[#FFFFFF] text-[#111815] flex-col justify-between py-4 transition-all duration-200 border-r border-[#E4E8E5] ${
          sidebarCollapsed ? 'lg:w-[76px] px-2.5' : 'lg:w-64 px-3.5'
        }`}
      >
        <div className="space-y-4 overflow-y-auto overflow-x-hidden flex-1 pr-0.5">
          {/* Top Fixed Branding + Collapse Control */}
          <div
            className={`hidden lg:flex items-center pb-3 border-b border-[#E4E8E5] ${
              sidebarCollapsed ? 'justify-center flex-col gap-2' : 'justify-between gap-2 px-1'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={resolveAssetBaseUrl('src/assets/images/freshtrack_logo_1796991357521.jpg')}
                alt="FreshTrack AI logo"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-xl object-cover border border-[#E4E8E5] shrink-0"
              />
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="font-bold text-sm leading-tight text-[#111815] truncate">
                    FreshTrack AI
                  </div>
                  <div className="text-[11px] text-[#6B7270] truncate">
                    Track Smarter. Waste Less.
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="ft-btn rounded-lg p-1.5 text-[#6B7270] hover:bg-[#ECEFED] hover:text-[#111815] cursor-pointer shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.9} />
              ) : (
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.9} />
              )}
            </button>
          </div>

          <nav aria-label="Primary navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-label={item.label}
                  onClick={() => handleNavigate(item.id)}
                  className={`ft-btn group relative w-full flex items-center rounded-xl py-2.5 text-xs font-medium cursor-pointer ${
                    sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                  } ${
                    isActive
                      ? 'bg-[#183B37] text-[#FFFFFF] font-semibold shadow-xs'
                      : 'bg-[#ECEFED]/55 text-[#111815] hover:bg-[#ECEFED] hover:text-[#111815]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#92DE64]' : 'text-[#6B7270] group-hover:text-[#111815]'
                      }`}
                      strokeWidth={1.9}
                    />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </span>

                  {!sidebarCollapsed && item.id === 'Notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-[#92DE64] px-1.5 py-0.5 text-[10px] font-bold text-[#111815] tabular-nums">
                      {unreadCount}
                    </span>
                  )}

                  {sidebarCollapsed && item.id === 'Notifications' && unreadCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-[#92DE64]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Household Footer */}
        <div className="pt-3 mt-3 border-t border-[#E4E8E5]">
          {sidebarCollapsed ? (
            <button
              type="button"
              title={`${user.full_name} · Household of ${user.household_size}`}
              onClick={() => handleNavigate('My Profile')}
              className="w-full flex justify-center p-1.5 rounded-xl hover:bg-[#ECEFED] cursor-pointer"
            >
              <span className="h-8 w-8 rounded-full bg-[#183B37] border border-[#DDE3DF] flex items-center justify-center text-xs font-bold text-white">
                {user.full_name.slice(0, 1).toUpperCase()}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavigate('My Profile')}
              className="w-full text-left rounded-xl px-2.5 py-2 hover:bg-[#ECEFED] transition-colors cursor-pointer"
            >
              <div className="text-xs font-semibold text-[#111815] truncate">{user.full_name}</div>
              <div className="text-[11px] text-[#6B7270] truncate">
                Household of {user.household_size} · {user.dietary_preference}
              </div>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 sm:p-8 max-w-[1380px] mx-auto w-full">
        <div key={currentPage} className="ft-page-enter">
          {currentPage === 'Dashboard' && kpis && (
            <DashboardPage
              user={user}
              kpis={kpis}
              activeItems={activeItems}
              recommendedRecipes={scoredRecipes.slice(0, 4)}
              unreadAlerts={unreadCount}
              onNavigate={handleNavigate}
              onConsumeItem={handleQuickConsume}
              onLoadSample={handleLoadSample}
              onResetSample={handleResetSample}
              onClearInventory={handleClearInventory}
              onRefreshNotifications={loadWorkspaceData}
            />
          )}

          {currentPage === 'My Food Inventory' && (
            <InventoryPage
              items={activeItems}
              onRefresh={loadWorkspaceData}
              onNavigate={handleNavigate}
              onToast={pushToast}
              onLoadSample={handleLoadSample}
              onResetSample={handleResetSample}
              onClearInventory={handleClearInventory}
            />
          )}

          {currentPage === 'Add Food' && (
            <AddFoodPage
              onAdded={loadWorkspaceData}
              onNavigate={handleNavigate}
              onToast={pushToast}
            />
          )}

          {currentPage === 'Expiry Tracker' && (
            <ExpiryTrackerPage
              items={activeItems}
              onRefresh={loadWorkspaceData}
              onNavigate={handleNavigate}
              onToast={pushToast}
              onLoadSample={handleLoadSample}
            />
          )}

          {currentPage === 'Recipe Finder' && (
            <RecipeFinderPage
              recipes={scoredRecipes}
              initialSearch={recipeSearchPrefill}
              initialRecipeId={recipeFocusId}
              onClearFocusRecipe={() => setRecipeFocusId(null)}
              onRefresh={loadWorkspaceData}
              onToast={pushToast}
            />
          )}

          {currentPage === 'Smart Meal Planner' && (
            <MealPlannerPage
              recipes={scoredRecipes}
              onRefreshDashboard={loadWorkspaceData}
              onToast={pushToast}
            />
          )}

          {currentPage === 'Shopping List' && (
            <ShoppingListPage
              activeInventory={activeItems}
              currencySymbol={currencySymbol}
              onToast={pushToast}
            />
          )}

          {currentPage === 'Food Waste Analytics' && (
            <AnalyticsPage currencySymbol={currencySymbol} />
          )}

          {currentPage === 'Notifications' && (
            <NotificationsPage onUnreadChange={loadWorkspaceData} onToast={pushToast} />
          )}

          {currentPage === 'My Profile' && (
            <ProfilePage
              user={user}
              onUserUpdated={(updated) => {
                setUser(updated);
                loadWorkspaceData();
                pushToast('Profile settings saved.', 'success');
              }}
            />
          )}

          {currentPage === 'Settings' && preferences && (
            <SettingsPage
              preferences={preferences}
              onUpdated={loadWorkspaceData}
              onToast={pushToast}
              onLoadSample={handleLoadSample}
              onResetSample={handleResetSample}
              onClearInventory={handleClearInventory}
            />
          )}

          {currentPage === 'About FreshTrack AI' && <AboutPage />}
        </div>
      </main>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
