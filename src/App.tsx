import React, { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AppProvider, useApp } from './state/AppContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { TaskFormModal } from './components/tasks/TaskFormModal';
import { TaskDetailDrawer } from './components/tasks/TaskDetailDrawer';
import { RescheduleTaskModal } from './components/tasks/RescheduleTaskModal';
import { ProjectFormModal } from './components/projects/ProjectFormModal';
import { CategoryManagerModal } from './components/categories/CategoryManagerModal';
import { InAppToastStack } from './components/notifications/NotificationCenter';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage }))
);
const DeadlineRadarPage = lazy(() =>
  import('./pages/DeadlineRadarPage').then((module) => ({ default: module.DeadlineRadarPage }))
);
const TasksPage = lazy(() =>
  import('./pages/TasksPage').then((module) => ({ default: module.TasksPage }))
);
const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((module) => ({ default: module.ProjectsPage }))
);
const CalendarPage = lazy(() =>
  import('./pages/CalendarPage').then((module) => ({ default: module.CalendarPage }))
);
const PlannerPage = lazy(() =>
  import('./pages/PlannerPage').then((module) => ({ default: module.PlannerPage }))
);
const AiAssistantPage = lazy(() =>
  import('./pages/AiAssistantPage').then((module) => ({ default: module.AiAssistantPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((module) => ({ default: module.HistoryPage }))
);
const FocusModePage = lazy(() =>
  import('./pages/FocusModePage').then((module) => ({ default: module.FocusModePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage }))
);

const WorkspaceShell: React.FC = () => {
  const { loading, error, activePage } = useApp();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [focusModeVisited, setFocusModeVisited] = useState(false);

  useEffect(() => {
    if (activePage === 'focus') setFocusModeVisited(true);
  }, [activePage]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B0D17] text-[#F8FAFC]">
        <div className="text-center space-y-3">
          <div className="w-9 h-9 border-2 border-violet-500 border-t-cyan-400 rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#94A3B8]">Initializing NeuroTask AI...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B0D17] p-4">
        <div className="max-w-md rounded-2xl bg-[#151827] border border-rose-500/30 p-6 text-center space-y-2">
          <h1 className="text-base font-semibold text-rose-400">
            Storage Initialization Failed
          </h1>
          <p className="text-sm text-[#94A3B8]">{error}</p>
        </div>
      </div>
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'radar':
        return <DeadlineRadarPage />;
      case 'tasks':
        return <TasksPage />;
      case 'projects':
        return <ProjectsPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'planner':
        return <PlannerPage />;
      case 'assistant':
        return <AiAssistantPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'history':
        return <HistoryPage />;
      case 'focus':
        return null;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <div className="pcc-app-shell h-screen flex overflow-hidden text-slate-900 dark:text-[#F8FAFC]">
      <Sidebar mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopHeader onOpenMobileNav={() => setMobileNavOpen(true)} />
        <main className="pcc-main flex-1 overflow-y-auto p-4 sm:p-6 lg:p-7">
          <div className="pcc-page-wrap max-w-7xl mx-auto">
            {(focusModeVisited || activePage === 'focus') && (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-sm text-[#94A3B8]">
                    Loading Focus Mode...
                  </div>
                }
              >
                <div hidden={activePage !== 'focus'}>
                  <FocusModePage />
                </div>
              </Suspense>
            )}
            <AnimatePresence mode="wait">
              <motion.div
                key={activePage}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <Suspense
                  fallback={
                    <div className="py-12 text-center text-sm text-[#94A3B8]">
                      Loading NeuroTask AI module...
                    </div>
                  }
                >
                  {renderPage()}
                </Suspense>
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>

      {/* Global Overlays */}
      <TaskDetailDrawer />
      <TaskFormModal />
      <RescheduleTaskModal />
      <ProjectFormModal />
      <CategoryManagerModal />
      <InAppToastStack />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <WorkspaceShell />
    </AppProvider>
  );
}
