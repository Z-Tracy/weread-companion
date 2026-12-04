import type { ExtensionMessage } from '../shared/types';

const MENU_EXPLAIN_ID = 'weread-companion-explain-selection';

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(() => undefined);
  }

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_EXPLAIN_ID,
      title: '用伴读助手三层拆解选中内容',
      contexts: ['selection'],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_EXPLAIN_ID || !tab?.windowId) return;

  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch {
    // Panel may already be open
  }

  const selectedText = info.selectionText?.trim() || '';
  if (selectedText) {
    await chrome.storage.local.set({
      pending_explain_selection: {
        text: selectedText,
        timestamp: Date.now(),
      },
    });
    setTimeout(() => {
      chrome.runtime
        .sendMessage({
          type: 'CONTEXT_MENU_EXPLAIN',
          selectedText,
        } satisfies ExtensionMessage)
        .catch(() => undefined);
    }, 260);
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  if (message?.type === 'CAPTURE_VISIBLE_TAB') {
    const windowId = sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT;
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({ ok: false, error: chrome.runtime.lastError?.message });
        return;
      }
      sendResponse({ ok: true, dataUrl });
    });
    return true; // keep async response channel open
  }
  return false;
});
