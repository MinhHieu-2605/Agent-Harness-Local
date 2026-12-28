// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: React, router, layout, các màn độc lập và CSS toàn cục ===
import { installUiMotion } from './effects/uiMotion.effect';
import { installUiFrameRate } from './effects/uiFrameRate.effect';
import { isTauri } from '@tauri-apps/api/core';
import { createTauriDesktop } from './api/tauriDesktop.api';
import { installTauriLifecycle, flushOtherChatWindow } from './core/services/tauriLifecycle.service';
import { installNativeWindowDrag } from './effects/nativeWindowDrag.effect';
import { flushPendingStorage } from './core/services/sessionPersistence.service';
import { StandaloneTerminalPage } from './pages/terminal/StandaloneTerminalPage';
import { StandaloneBrowserPage } from './pages/browser/StandaloneBrowserPage';
import { StandaloneChatPage } from './pages/home/StandaloneChatPage';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SshPage } from './pages/ssh/SshPage';
import { COLAB_ROUTE, NAVIGATION_ITEMS, SSH_ROUTE } from './config/navigation.config';
import { MainLayout } from './layouts/MainLayout';
import { AppearanceLayout } from './layouts/AppearanceLayout';
import { HomePage } from './pages/home/HomePage';
import { LibraryPage } from './pages/library/LibraryPage';
import { ColabPage } from './pages/colab/ColabPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import './styles/global.css';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Điểm gắn ứng dụng vào HTML ===
installUiFrameRate();installUiMotion();
const ROOT_ELEMENT = document.getElementById('root');
if (isTauri()) {
  window.desktop = createTauriDesktop(async () => { await flushPendingStorage(); await flushOtherChatWindow(); });
  void installTauriLifecycle(flushPendingStorage, installNativeWindowDrag).catch((error) => console.error('Native lifecycle setup failed', error));
}
const AppRouter = window.desktop ? HashRouter : BrowserRouter;
const TERMINAL_WINDOW = new URLSearchParams(window.location.search).get('terminal')==='1';
const BROWSER_WINDOW = new URLSearchParams(window.location.search).get('browser')==='1';
const MEMORY_WINDOW = new URLSearchParams(window.location.search).get('memory') === '1';
const StandaloneMemoryPage = lazy(() => import('./pages/memory/StandaloneMemoryPage').then(module => ({default: module.StandaloneMemoryPage})));
const CODE_WINDOW = new URLSearchParams(window.location.search).get('code') === '1';
const StandaloneCodePage = lazy(() => import('./pages/code/StandaloneCodePage').then(module => ({ default: module.StandaloneCodePage })));
const CHAT_WINDOW_ID = new URLSearchParams(window.location.search).get('chat');

// === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Bootstrap các route, không để page import lẫn nhau ===
if (!ROOT_ELEMENT) throw new Error('Application root element was not found.');

createRoot(ROOT_ELEMENT).render(
  <StrictMode>
    <AppearanceLayout>
    {MEMORY_WINDOW && isTauri() ? <Suspense fallback={null}><StandaloneMemoryPage /></Suspense> : CODE_WINDOW && isTauri() ? <Suspense fallback={null}><StandaloneCodePage /></Suspense> : TERMINAL_WINDOW && isTauri() ? <StandaloneTerminalPage /> : BROWSER_WINDOW && isTauri() ? <StandaloneBrowserPage /> : CHAT_WINDOW_ID && isTauri() ? <StandaloneChatPage sessionId={CHAT_WINDOW_ID} /> : <AppRouter>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path={NAVIGATION_ITEMS[0].path} element={<HomePage />} />
          <Route path={NAVIGATION_ITEMS[1].path} element={<LibraryPage />} />
          <Route path={NAVIGATION_ITEMS[2].path} element={<SettingsPage />} />
          <Route path={COLAB_ROUTE} element={<ColabPage />} />
          <Route path={SSH_ROUTE} element={<SshPage />} />
          <Route path="*" element={<Navigate to={NAVIGATION_ITEMS[0].path} replace />} />
        </Route>
      </Routes>
    </AppRouter>}
    </AppearanceLayout>
  </StrictMode>,
);
