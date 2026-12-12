// Test-only bridge for browser interactions; not imported by production.
import type { DesktopWindowState, DesktopWindowTarget } from '../../src/config/folder.config';
const listeners = new Set<(state: DesktopWindowState) => void>();
const maximized = { main: false, chat: false };
function record(command: string, target: DesktopWindowTarget) { document.documentElement.dataset.windowCommand = `${target}:${command}`; }
window.desktop = {
  pickDirectory: async () => null,
  minimizeWindow: async (target) => record('minimize', target),
  toggleMaximizeWindow: async (target) => { maximized[target] = !maximized[target]; record('maximize', target); for (const listener of listeners) listener({ target, isMaximized: maximized[target] }); },
  closeWindow: async (target) => record('close', target),
  getWindowState: async (target) => ({ target, isMaximized: maximized[target] }),
  onWindowState: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
