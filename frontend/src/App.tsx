import { useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { useSmartWell } from './hooks/useSmartWell';
import { ActivityHistoryPage } from './pages/ActivityHistoryPage';
import { DashboardPage } from './pages/DashboardPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { PumpControlPage } from './pages/PumpControlPage';
import { SettingsPage } from './pages/SettingsPage';
import type { NavPage } from './types/iot';

export function App() {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    settings,
    status,
    esp32Connected,
    lastUpdatedAt,
    isBusy,
    feedback,
    history,
    activities,
    handlePumpCommand,
    handleModeChange,
    handleResetAlarm,
    handleSaveSettings,
    handleCalibratePoint,
    handleToggleMockMode,
    handleTriggerSimScenario,
    clearHistory,
    clearActivities,
    dismissFeedback,
  } = useSmartWell();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        esp32Connected={esp32Connected}
        mockMode={settings.mockMode}
        alarmActive={status.alarm !== 'NONE'}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          activePage={activePage}
          mockMode={settings.mockMode}
          esp32Connected={esp32Connected}
          mqttTopicPrefix={settings.mqttTopicPrefix}
          alarm={status.alarm}
          isBusy={isBusy}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onToggleMockMode={handleToggleMockMode}
          onResetAlarm={handleResetAlarm}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {feedback && (
            <div
              className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xs sm:text-sm ${
                feedback.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : feedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-sky-200 bg-sky-50 text-sky-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {feedback.type === 'error' ? (
                  <AlertCircle className="h-4.5 w-4.5 shrink-0" />
                ) : feedback.type === 'success' ? (
                  <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                ) : (
                  <Info className="h-4.5 w-4.5 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={dismissFeedback}
                className="rounded-lg p-1 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activePage === 'dashboard' && (
            <DashboardPage
              status={status}
              settings={settings}
              esp32Connected={esp32Connected}
              lastUpdatedAt={lastUpdatedAt}
              history={history}
              activities={activities}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'monitoring' && (
            <MonitoringPage
              history={history}
              settings={settings}
              onClearHistory={clearHistory}
            />
          )}

          {activePage === 'control' && (
            <PumpControlPage
              status={status}
              settings={settings}
              esp32Connected={esp32Connected}
              isBusy={isBusy}
              onPumpCommand={handlePumpCommand}
              onModeChange={handleModeChange}
              onResetAlarm={handleResetAlarm}
              onTriggerSimScenario={handleTriggerSimScenario}
            />
          )}

          {activePage === 'history' && (
            <ActivityHistoryPage
              activities={activities}
              onClearActivities={clearActivities}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              settings={settings}
              isBusy={isBusy}
              onSaveSettings={handleSaveSettings}
              onCalibratePoint={handleCalibratePoint}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
