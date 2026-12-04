import { extractGenericContext } from './adapters/generic';
import { extractWeReadContext, isWeReadUrl } from './adapters/weread';
import type { ExtensionMessage, PageContext } from '../shared/types';

function getCurrentPageContext(): PageContext {
  if (isWeReadUrl(location.href)) {
    return extractWeReadContext(document, location.href);
  }
  return extractGenericContext(document, location.href);
}

let lastSentSelection = '';

function notifySelectionChanged() {
  const selectedText = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() || '';
  if (!selectedText || selectedText === lastSentSelection || selectedText.length < 2) {
    return;
  }
  lastSentSelection = selectedText;
  const ctx = getCurrentPageContext();
  chrome.runtime
    .sendMessage({
      type: 'SELECTION_CHANGED',
      selectedText,
      bookTitle: ctx.bookTitle,
      chapterTitle: ctx.chapterTitle,
    } satisfies ExtensionMessage)
    .catch(() => {
      // Side panel might not be open yet; ignore
    });
}

document.addEventListener('mouseup', () => {
  setTimeout(notifySelectionChanged, 80);
});

function cropDataUrl(
  fullDataUrl: string,
  rect: { x: number; y: number; width: number; height: number; dpr: number },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const sx = Math.max(0, Math.round(rect.x * rect.dpr));
      const sy = Math.max(0, Math.round(rect.y * rect.dpr));
      const sw = Math.min(img.width - sx, Math.max(1, Math.round(rect.width * rect.dpr)));
      const sh = Math.min(img.height - sy, Math.max(1, Math.round(rect.height * rect.dpr)));
      canvas.width = sw;
      canvas.height = sh;
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx2d.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Failed to decode screenshot'));
    img.src = fullDataUrl;
  });
}

function launchRegionSnipper() {
  const existing = document.getElementById('__wr_companion_snipper__');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = '__wr_companion_snipper__';
  Object.assign(overlay.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483646',
    cursor: 'crosshair',
    backgroundColor: 'rgba(18, 22, 25, 0.28)',
    userSelect: 'none',
  });

  const banner = document.createElement('div');
  banner.textContent = '拖拽框选公式、架构图或难懂段落 · 按 Esc 取消';
  Object.assign(banner.style, {
    position: 'fixed',
    top: '18px',
    left: '50%',
    transform: 'translateX(-50%)',
    padding: '8px 16px',
    borderRadius: '999px',
    backgroundColor: '#1c1917',
    color: '#fafaf9',
    fontSize: '13px',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
    pointerEvents: 'none',
  });
  overlay.appendChild(banner);

  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed',
    border: '2px solid #b45309',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderRadius: '4px',
    display: 'none',
    pointerEvents: 'none',
  });
  overlay.appendChild(box);

  let startX = 0;
  let startY = 0;
  let dragging = false;

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      cleanup();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  overlay.addEventListener('mousedown', (e) => {
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    box.style.display = 'block';
    box.style.left = `${startX}px`;
    box.style.top = `${startY}px`;
    box.style.width = '0px';
    box.style.height = '0px';
  });

  overlay.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const x = Math.min(startX, e.clientX);
    const y = Math.min(startY, e.clientY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
    box.style.width = `${w}px`;
    box.style.height = `${h}px`;
  });

  overlay.addEventListener('mouseup', async (e) => {
    if (!dragging) return;
    dragging = false;
    const x = Math.min(startX, e.clientX);
    const y = Math.min(startY, e.clientY);
    const width = Math.abs(e.clientX - startX);
    const height = Math.abs(e.clientY - startY);
    cleanup();

    if (width < 14 || height < 14) {
      return;
    }

    // Allow browser one frame to paint without overlay before capturing tab
    await new Promise((r) => setTimeout(r, 70));
    try {
      const resp = (await chrome.runtime.sendMessage({
        type: 'CAPTURE_VISIBLE_TAB',
      } satisfies ExtensionMessage)) as { ok: boolean; dataUrl?: string };

      if (resp?.ok && resp.dataUrl) {
        const cropped = await cropDataUrl(resp.dataUrl, {
          x,
          y,
          width,
          height,
          dpr: window.devicePixelRatio || 1,
        });
        const ctx = getCurrentPageContext();
        await chrome.runtime.sendMessage({
          type: 'SNIP_CAPTURED',
          dataUrl: cropped,
          bookTitle: ctx.bookTitle,
          chapterTitle: ctx.chapterTitle,
        } satisfies ExtensionMessage);
      }
    } catch {
      // ignore capture failure on restricted chrome:// pages
    }
  });

  document.body.appendChild(overlay);
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message?.type === 'GET_PAGE_CONTEXT') {
    sendResponse(getCurrentPageContext());
    return false;
  }
  if (message?.type === 'START_REGION_SNIP') {
    launchRegionSnipper();
    sendResponse({ ok: true });
    return false;
  }
  return false;
});
