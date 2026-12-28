// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Gắn vùng kéo DOM vào hành động do bootstrap cung cấp ===
export function installNativeWindowDrag(windowLabel: string, move: () => void, resize: () => void) {
  function drag(event: PointerEvent) {
    const target = event.target as Element;
    if ((windowLabel === 'terminal-window' || windowLabel === 'code-window' || windowLabel === 'memory-window') && event.button === 0 && target.closest('.terminal-native-resize-handle, .code-native-resize-handle, .memory-native-resize-handle')){resize();return;}
    if(windowLabel==='browser-window'&&event.button===0&&target.closest('.browser-resize-handle')){resize();return;}
    if (event.button === 0 && target.closest('.topbar, .terminal-window-heading, .terminal-panel.is-standalone .terminal-heading, .chat-window-heading, .browser-window.is-standalone .browser-toolbar') && !target.closest('button, a, input, textarea, select, [role="separator"]')) move();
  }
  document.addEventListener('pointerdown', drag);
  return () => document.removeEventListener('pointerdown', drag);
}
