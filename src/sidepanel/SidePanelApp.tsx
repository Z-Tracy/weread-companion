import {
  BookOpen,
  ChevronDown,
  Compass,
  Layers,
  LifeBuoy,
  Moon,
  PenTool,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_LLM_SETTINGS,
  loadLLMSettings,
  storage,
} from '../shared/storage';
import type { ExtensionMessage, LLMSettings, PageContext } from '../shared/types';
import { CardsView } from './views/CardsView';
import { GpsView } from './views/GpsView';
import { OutputView } from './views/OutputView';
import { RescueView } from './views/RescueView';
import { SettingsView } from './views/SettingsView';

export type CompanionTab = 'gps' | 'rescue' | 'output' | 'cards';

const FALLBACK_CONTEXT: PageContext = {
  source: 'weread',
  url: 'https://weread.qq.com/',
  bookId: 'wr_default_book',
  bookTitle: '等待连接微信读书或技术网页…',
  chapterId: 'wr_default_ch',
  chapterTitle: '请在左侧打开一本书或点击刷新同步',
  toc: [],
  chapterExcerpt: '',
  selectedText: '',
  highlights: [],
  capturedAt: Date.now(),
};

interface SidePanelAppProps {
  mode?: 'extension' | 'mobile' | 'simulator';
  initialTab?: CompanionTab;
  autoExplainNonce?: number;
  externalContext?: PageContext;
  externalSelection?: string;
  externalScreenshot?: string;
  onClearExternalScreenshot?: () => void;
  onRequestExternalSnip?: () => void;
  onOpenBookSwitcher?: () => void;
  onDetectedBook?: (bookTitle: string, chapterTitle?: string) => void;
  onDataSynced?: () => void;
}

function isChromeExtensionEnv(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime?.id) &&
    Boolean(chrome.tabs?.query)
  );
}

export function SidePanelApp({
  mode,
  initialTab,
  autoExplainNonce = 0,
  externalContext,
  externalSelection,
  externalScreenshot,
  onClearExternalScreenshot,
  onRequestExternalSnip,
  onOpenBookSwitcher,
  onDetectedBook,
  onDataSynced,
}: SidePanelAppProps) {
  const effectiveMode = mode ?? (externalContext ? 'simulator' : 'extension');

  const [activeTab, setActiveTab] = useState<CompanionTab>(initialTab ?? 'gps');
  const [showSettings, setShowSettings] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  const [context, setContext] = useState<PageContext>(externalContext ?? FALLBACK_CONTEXT);
  const [settings, setSettings] = useState<LLMSettings>(DEFAULT_LLM_SETTINGS);
  const [dueCount, setDueCount] = useState(0);

  const [incomingSelection, setIncomingSelection] = useState('');
  const [incomingScreenshot, setIncomingScreenshot] = useState<string | undefined>(undefined);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    loadLLMSettings().then(setSettings);
  }, []);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Sync external props when present (Mobile PWA / Simulator)
  useEffect(() => {
    if (externalContext) {
      setContext(externalContext);
    }
  }, [externalContext]);

  useEffect(() => {
    if (externalSelection) {
      setIncomingSelection(externalSelection);
      setActiveTab('rescue');
    }
  }, [externalSelection]);

  useEffect(() => {
    if (externalScreenshot) {
      setIncomingScreenshot(externalScreenshot);
      setActiveTab('rescue');
    }
  }, [externalScreenshot]);

  const refreshDueCount = useCallback(
    async (bookId: string) => {
      try {
        const due =
          effectiveMode === 'mobile'
            ? await storage.listDueCards(Date.now())
            : await storage.listDueCards(Date.now(), bookId);
        setDueCount(due.length);
      } catch {
        setDueCount(0);
      }
    },
    [effectiveMode],
  );

  useEffect(() => {
    refreshDueCount(context.bookId);
  }, [context.bookId, refreshDueCount]);

  const syncFromActiveTab = useCallback(async () => {
    if (externalContext || !isChromeExtensionEnv()) return;
    setSyncing(true);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url || tab.url.startsWith('chrome://')) {
        setSyncing(false);
        return;
      }

      let pageCtx: PageContext | undefined;
      try {
        pageCtx = (await chrome.tabs.sendMessage(tab.id, {
          type: 'GET_PAGE_CONTEXT',
        } satisfies ExtensionMessage)) as PageContext;
      } catch {
        if (chrome.scripting?.executeScript) {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js'],
          });
          pageCtx = (await chrome.tabs.sendMessage(tab.id, {
            type: 'GET_PAGE_CONTEXT',
          } satisfies ExtensionMessage)) as PageContext;
        }
      }

      if (pageCtx?.bookTitle) {
        setContext(pageCtx);
        if (pageCtx.selectedText) {
          setIncomingSelection(pageCtx.selectedText);
        }
        // Persist book profile into IndexedDB so PC books sync cleanly to mobile
        await storage.saveBook({
          bookId: pageCtx.bookId,
          bookTitle: pageCtx.bookTitle,
          author: pageCtx.author,
          currentChapterId: pageCtx.chapterId,
          currentChapterTitle: pageCtx.chapterTitle,
          chapterExcerpt: pageCtx.chapterExcerpt.slice(0, 1800),
          lastReadAt: Date.now(),
        });
      }
    } catch {
      // Ignore restricted tab access errors
    } finally {
      setSyncing(false);
    }
  }, [externalContext]);

  // Initial sync + Chrome extension listeners
  useEffect(() => {
    if (externalContext || !isChromeExtensionEnv()) return;

    syncFromActiveTab();

    chrome.storage.local.get('pending_explain_selection').then((res) => {
      const pending = res?.pending_explain_selection as
        | { text: string; timestamp: number }
        | undefined;
      if (pending && Date.now() - pending.timestamp < 15000) {
        setIncomingSelection(pending.text);
        setActiveTab('rescue');
        chrome.storage.local.remove('pending_explain_selection');
      }
    });

    const onRuntimeMessage = (msg: ExtensionMessage) => {
      if (msg?.type === 'SELECTION_CHANGED' && msg.selectedText) {
        setIncomingSelection(msg.selectedText);
      } else if (msg?.type === 'CONTEXT_MENU_EXPLAIN' && msg.selectedText) {
        setIncomingSelection(msg.selectedText);
        setActiveTab('rescue');
      } else if (msg?.type === 'SNIP_CAPTURED' && msg.dataUrl) {
        setIncomingScreenshot(msg.dataUrl);
        setActiveTab('rescue');
      }
    };

    const onTabUpdated = (_tabId: number, changeInfo: { status?: string }) => {
      if (changeInfo.status === 'complete') {
        syncFromActiveTab();
      }
    };

    chrome.runtime.onMessage.addListener(onRuntimeMessage);
    chrome.tabs.onActivated.addListener(syncFromActiveTab);
    chrome.tabs.onUpdated.addListener(onTabUpdated);

    return () => {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      chrome.tabs.onActivated.removeListener(syncFromActiveTab);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    };
  }, [externalContext, syncFromActiveTab]);

  const handleRequestRegionSnip = async () => {
    if (onRequestExternalSnip) {
      onRequestExternalSnip();
      return;
    }
    if (!isChromeExtensionEnv()) return;

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: 'START_REGION_SNIP',
      } satisfies ExtensionMessage);
    } catch {
      if (chrome.scripting?.executeScript) {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js'],
        });
        await chrome.tabs.sendMessage(tab.id, {
          type: 'START_REGION_SNIP',
        } satisfies ExtensionMessage);
      }
    }
  };

  const handleClearScreenshot = () => {
    setIncomingScreenshot(undefined);
    onClearExternalScreenshot?.();
  };

  const sourceLabel =
    context.source === 'weread'
      ? '微信读书'
      : context.source === 'simulator'
        ? '微信读书演练台'
        : context.source === 'mobile'
          ? '手机 PWA'
          : '技术网页';

  const renderNavBar = (isBottom: boolean) => (
    <nav
      className={isBottom ? 'sp-nav sp-nav-bottom' : 'sp-nav'}
      aria-label="伴读闭环阶段"
    >
      <button
        id="tab-gps"
        type="button"
        className="sp-tab-btn"
        data-active={activeTab === 'gps' ? 'true' : 'false'}
        onClick={() => setActiveTab('gps')}
      >
        <Compass size={isBottom ? 16 : 13} />
        <span>GPS导读</span>
      </button>

      <button
        id="tab-rescue"
        type="button"
        className="sp-tab-btn"
        data-active={activeTab === 'rescue' ? 'true' : 'false'}
        onClick={() => setActiveTab('rescue')}
      >
        <LifeBuoy size={isBottom ? 16 : 13} />
        <span>卡壳急救</span>
      </button>

      <button
        id="tab-output"
        type="button"
        className="sp-tab-btn"
        data-active={activeTab === 'output' ? 'true' : 'false'}
        onClick={() => setActiveTab('output')}
      >
        <PenTool size={isBottom ? 16 : 13} />
        <span>输出检验</span>
      </button>

      <button
        id="tab-cards"
        type="button"
        className="sp-tab-btn"
        data-active={activeTab === 'cards' ? 'true' : 'false'}
        onClick={() => setActiveTab('cards')}
      >
        <Layers size={isBottom ? 16 : 13} />
        <span>卡片箱</span>
        {dueCount > 0 && <span className="sp-badge">{dueCount}</span>}
      </button>
    </nav>
  );

  return (
    <div className="sp-shell" data-mode={effectiveMode}>
      {/* Top Book & Chapter Bar */}
      <header className="sp-header">
        <div className="sp-header-top">
          {onOpenBookSwitcher ? (
            <button
              id="btn-open-book-switcher"
              type="button"
              className="sp-brand sp-brand-clickable"
              onClick={onOpenBookSwitcher}
              title="切换当前伴读书籍或章节"
            >
              <span className="sp-brand-mark" aria-hidden="true">
                脉
              </span>
              <div className="sp-book-meta">
                <h1 className="sp-book-title" title={context.bookTitle}>
                  {context.bookTitle}
                </h1>
              </div>
              <ChevronDown size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            </button>
          ) : (
            <div className="sp-brand">
              <span className="sp-brand-mark" aria-hidden="true">
                脉
              </span>
              <div className="sp-book-meta">
                <h1 className="sp-book-title" title={context.bookTitle}>
                  {context.bookTitle}
                </h1>
              </div>
            </div>
          )}

          <div className="sp-header-actions">
            {effectiveMode === 'extension' && (
              <button
                id="btn-sync-page"
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={syncFromActiveTab}
                title="重新同步当前微信读书章节与目录"
              >
                <RefreshCw size={14} />
              </button>
            )}
            <button
              id="btn-toggle-theme"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? '切换亮色纸感主题' : '切换暗色护眼主题'}
            >
              {darkMode ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button
              id="btn-open-settings"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowSettings((s) => !s)}
              title="模型接口、同步与手机接入配置"
            >
              <Settings size={14} />
            </button>
          </div>
        </div>

        <div className="sp-chapter-bar">
          <div className="sp-chapter-name" title={context.chapterTitle}>
            <BookOpen size={12} style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {syncing ? '正在同步章节…' : context.chapterTitle}
            </span>
          </div>
          <span className="sp-source-tag">
            {sourceLabel} · {settings.preset === 'mock' ? '演示引擎' : settings.preset}
          </span>
        </div>
      </header>

      {/* Top Nav for Desktop Extension / Simulator */}
      {!showSettings && effectiveMode !== 'mobile' && renderNavBar(false)}

      {/* Main Scrollable Stage */}
      <main className="sp-main">
        {showSettings ? (
          <SettingsView
            settings={settings}
            onSave={(next) => setSettings(next)}
            onClose={() => setShowSettings(false)}
            onDataSynced={() => {
              refreshDueCount(context.bookId);
              onDataSynced?.();
            }}
          />
        ) : (
          <>
            {activeTab === 'gps' && (
              <GpsView
                context={context}
                settings={settings}
                onJumpToRescueWithText={(txt) => {
                  setIncomingSelection(txt);
                  setActiveTab('rescue');
                }}
              />
            )}

            {activeTab === 'rescue' && (
              <RescueView
                mode={effectiveMode}
                context={context}
                settings={settings}
                incomingSelection={incomingSelection}
                incomingScreenshot={incomingScreenshot}
                autoExplainNonce={autoExplainNonce}
                onSetScreenshot={(dataUrl) => setIncomingScreenshot(dataUrl)}
                onBookDetected={onDetectedBook}
                onClearIncomingScreenshot={handleClearScreenshot}
                onRequestRegionSnip={handleRequestRegionSnip}
                onCardsChanged={() => refreshDueCount(context.bookId)}
              />
            )}

            {activeTab === 'output' && (
              <OutputView
                context={context}
                settings={settings}
                onCardsChanged={() => refreshDueCount(context.bookId)}
              />
            )}

            {activeTab === 'cards' && (
              <CardsView
                mode={effectiveMode}
                context={context}
                onCardsChanged={() => refreshDueCount(context.bookId)}
              />
            )}
          </>
        )}
      </main>

      {/* Bottom Thumb Nav for Mobile PWA */}
      {!showSettings && effectiveMode === 'mobile' && renderNavBar(true)}
    </div>
  );
}
