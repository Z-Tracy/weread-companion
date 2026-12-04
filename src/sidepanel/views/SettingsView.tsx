import {
  Check,
  CloudUpload,
  Copy,
  Download,
  Eye,
  EyeOff,
  PlugZap,
  RefreshCw,
  Save,
  Smartphone,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { testLLMConnection } from '../../services/llm';
import {
  DEFAULT_SYNC_SETTINGS,
  PRESET_DEFAULTS,
  loadSyncSettings,
  saveLLMSettings,
  saveSyncSettings,
  storage,
} from '../../shared/storage';
import { parseBackupJson, syncWithGitHubGist } from '../../shared/syncService';
import type { LLMProviderPreset, LLMSettings, SyncSettings } from '../../shared/types';

interface SettingsViewProps {
  settings: LLMSettings;
  onSave: (next: LLMSettings) => void;
  onClose: () => void;
  onDataSynced?: () => void;
}

const DEFAULT_DEPLOYED_MOBILE_URL =
  'https://z-tracy.github.io/weread-companion/mobile.html';

function computeShortcutTemplateUrl(): string {
  if (typeof window === 'undefined') {
    return `${DEFAULT_DEPLOYED_MOBILE_URL}?tab=rescue&auto=1&text=`;
  }
  const { protocol, origin, pathname } = window.location;
  if (protocol === 'http:' || protocol === 'https:') {
    const baseDir = pathname.replace(/\/[^/]*$/, '/');
    return `${origin}${baseDir}mobile.html?tab=rescue&auto=1&text=`;
  }
  return `${DEFAULT_DEPLOYED_MOBILE_URL}?tab=rescue&auto=1&text=`;
}

export function SettingsView({
  settings,
  onSave,
  onClose,
  onDataSynced,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<LLMSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saved, setSaved] = useState(false);

  // Sync settings & status
  const [syncDraft, setSyncDraft] = useState<SyncSettings>(DEFAULT_SYNC_SETTINGS);
  const [showToken, setShowToken] = useState(false);
  const [syncingGist, setSyncingGist] = useState(false);
  const [syncSaved, setSyncSaved] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedShortcut, setCopiedShortcut] = useState(false);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    loadSyncSettings().then(setSyncDraft);
  }, []);

  const handlePresetChange = (preset: LLMProviderPreset) => {
    const info = PRESET_DEFAULTS[preset];
    setDraft((prev) => ({
      ...prev,
      preset,
      baseUrl: info.baseUrl || prev.baseUrl,
      model: info.model,
      visionModel: info.visionModel || prev.visionModel,
    }));
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const msg = await testLLMConnection(draft);
      setTestResult({ ok: true, message: msg });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '连接测试失败',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    await saveLLMSettings(draft);
    onSave(draft);
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 500);
  };

  const handleExportJson = async () => {
    try {
      const bundle = await storage.exportFullBackup({ includeScreenshots: false });
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `zhimai-backup-${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setSyncNotice({
        ok: true,
        message: `已导出全量快照（${bundle.books.length} 本书 / ${bundle.cards.length} 张卡片）。`,
      });
    } catch (err) {
      setSyncNotice({
        ok: false,
        message: err instanceof Error ? err.message : '导出备份失败',
      });
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const bundle = parseBackupJson(text);
      const counts = await storage.mergeBackup(bundle);
      setSyncNotice({
        ok: true,
        message: `导入合并成功：新增 ${counts.booksAdded} 本书、${counts.cardsAdded} 张卡片，更新 ${counts.cardsUpdated} 条复习进度。`,
      });
      onDataSynced?.();
    } catch (err) {
      setSyncNotice({
        ok: false,
        message: err instanceof Error ? err.message : '导入合并失败',
      });
    }
  };

  const handleSaveSyncConfig = async () => {
    await saveSyncSettings(syncDraft);
    setSyncSaved(true);
    setTimeout(() => setSyncSaved(false), 1400);
  };

  const handleSyncNow = async () => {
    setSyncingGist(true);
    setSyncNotice(null);
    try {
      await saveSyncSettings(syncDraft);
      const res = await syncWithGitHubGist(syncDraft);
      const nextSettings: SyncSettings = {
        ...syncDraft,
        gistId: res.gistId,
        lastSyncedAt: res.syncedAt,
        lastSyncSummary: res.summaryText,
      };
      await saveSyncSettings(nextSettings);
      setSyncDraft(nextSettings);
      setSyncNotice({ ok: true, message: res.summaryText });
      onDataSynced?.();
    } catch (err) {
      setSyncNotice({
        ok: false,
        message: err instanceof Error ? err.message : '同步失败，请检查 Token 与 Gist ID',
      });
    } finally {
      setSyncingGist(false);
    }
  };

  const shortcutTemplateUrl = computeShortcutTemplateUrl();

  const handleCopyShortcutUrl = async () => {
    await navigator.clipboard.writeText(shortcutTemplateUrl);
    setCopiedShortcut(true);
    setTimeout(() => setCopiedShortcut(false), 2000);
  };

  const presetMeta = PRESET_DEFAULTS[draft.preset];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Card 1: LLM Provider Settings */}
      <section className="surface-card">
        <div className="section-eyebrow">
          <span>AI 模型接口配置（纯本地存储）</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            返回伴读
          </button>
        </div>

        <div style={{ marginBottom: '10px' }}>
          <label htmlFor="llm-preset-select" className="field-label">
            选择推理服务预设
          </label>
          <select
            id="llm-preset-select"
            className="select-control"
            value={draft.preset}
            onChange={(e) => handlePresetChange(e.target.value as LLMProviderPreset)}
          >
            {(Object.keys(PRESET_DEFAULTS) as LLMProviderPreset[]).map((key) => (
              <option key={key} value={key}>
                {PRESET_DEFAULTS[key].label}
              </option>
            ))}
          </select>
          <p style={{ margin: '5px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
            {presetMeta.hint}
          </p>
        </div>

        {draft.preset !== 'mock' && (
          <>
            <div style={{ marginBottom: '10px' }}>
              <label htmlFor="llm-baseurl-input" className="field-label">
                API Base URL
              </label>
              <input
                id="llm-baseurl-input"
                type="text"
                className="input-control"
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                placeholder="https://api.deepseek.com/v1"
              />
            </div>

            {draft.preset !== 'ollama' && (
              <div style={{ marginBottom: '10px' }}>
                <label htmlFor="llm-apikey-input" className="field-label">
                  API Key（仅保存在当前设备浏览器本地）
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id="llm-apikey-input"
                    type={showKey ? 'text' : 'password'}
                    className="input-control"
                    value={draft.apiKey}
                    onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                    placeholder="sk-..."
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowKey((v) => !v)}
                    title={showKey ? '隐藏密钥' : '显示密钥'}
                  >
                    {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
            )}

            <div style={{ marginBottom: '10px' }}>
              <label htmlFor="llm-model-input" className="field-label">
                文本推理模型名称 (Model)
              </label>
              <input
                id="llm-model-input"
                type="text"
                className="input-control"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                placeholder="deepseek-chat / gpt-4o-mini"
              />
            </div>

            <div style={{ marginBottom: '12px' }}>
              <label htmlFor="llm-vision-input" className="field-label">
                多模态截图识图模型 (可选，用于截屏公式/图表)
              </label>
              <input
                id="llm-vision-input"
                type="text"
                className="input-control"
                value={draft.visionModel || ''}
                onChange={(e) => setDraft({ ...draft, visionModel: e.target.value })}
                placeholder="留空则默认使用上方模型"
              />
            </div>
          </>
        )}

        {testResult && (
          <div
            className={`inline-notice ${
              testResult.ok ? 'inline-notice-success' : 'inline-notice-error'
            }`}
            style={{ marginBottom: '10px' }}
          >
            {testResult.message}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <button
            id="btn-test-llm"
            type="button"
            className="btn btn-secondary"
            disabled={testing}
            onClick={handleTest}
          >
            <PlugZap size={14} />
            {testing ? '测试中…' : '测试连通性'}
          </button>
          <button
            id="btn-save-llm"
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
          >
            {saved ? <Check size={14} /> : <Save size={14} />}
            {saved ? '已保存' : '保存配置'}
          </button>
        </div>
      </section>

      {/* Card 2: PC <-> Mobile Zero-Backend Sync */}
      <section className="surface-card">
        <div className="section-eyebrow">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <CloudUpload size={13} />
            多端数据同步（PC 扩展 ↔ 手机 PWA）
          </span>
        </div>
        <p style={{ margin: '0 0 10px', fontSize: '12px', color: 'var(--text-secondary)' }}>
          零服务器设计：可通过 JSON 文件互传合并，或用个人 GitHub 私密 Gist 一键合并两端笔记与 SM-2 复习进度。
        </p>

        {/* JSON Snapshot Export / Import */}
        <input
          ref={jsonFileInputRef}
          id="input-import-backup-json"
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleImportJson}
        />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
          <button
            id="btn-export-backup-json"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleExportJson}
          >
            <Download size={13} />
            导出 JSON 快照
          </button>
          <button
            id="btn-import-backup-json"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => jsonFileInputRef.current?.click()}
          >
            <Upload size={13} />
            导入并合并 JSON
          </button>
        </div>

        {/* GitHub Private Gist Sync */}
        <div
          style={{
            paddingTop: '10px',
            borderTop: '1px solid var(--border-hairline)',
          }}
        >
          <div style={{ marginBottom: '8px' }}>
            <label htmlFor="sync-github-token" className="field-label">
              GitHub Token（创建时仅勾选 gist 权限）
            </label>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                id="sync-github-token"
                type={showToken ? 'text' : 'password'}
                className="input-control"
                value={syncDraft.githubToken}
                onChange={(e) => setSyncDraft({ ...syncDraft, githubToken: e.target.value })}
                placeholder="ghp_... 或 github_pat_..."
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowToken((v) => !v)}
                aria-label="切换 Token 显示"
              >
                {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: '10px' }}>
            <label htmlFor="sync-gist-id" className="field-label">
              Gist ID（首次同步留空自动新建私密 Gist；第二台设备填入同一 ID）
            </label>
            <input
              id="sync-gist-id"
              type="text"
              className="input-control"
              value={syncDraft.gistId}
              onChange={(e) => setSyncDraft({ ...syncDraft, gistId: e.target.value })}
              placeholder="首次同步后自动生成"
            />
          </div>

          {syncNotice && (
            <div
              className={`inline-notice ${
                syncNotice.ok ? 'inline-notice-success' : 'inline-notice-error'
              }`}
              style={{ marginBottom: '10px' }}
            >
              {syncNotice.message}
            </div>
          )}

          {syncDraft.lastSyncedAt && !syncNotice && (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
              上次同步：{new Date(syncDraft.lastSyncedAt).toLocaleString()} · {syncDraft.lastSyncSummary}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <button
              id="btn-save-sync-config"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleSaveSyncConfig}
            >
              {syncSaved ? <Check size={13} /> : <Save size={13} />}
              {syncSaved ? '已保存' : '保存同步配置'}
            </button>
            <button
              id="btn-sync-gist-now"
              type="button"
              className="btn btn-primary btn-sm"
              disabled={syncingGist}
              onClick={handleSyncNow}
            >
              <RefreshCw size={13} />
              {syncingGist ? '合并同步中…' : '立即双向同步'}
            </button>
          </div>
        </div>
      </section>

      {/* Card 3: Mobile Installation & Quick Integration Guide */}
      <section className="surface-card">
        <div className="section-eyebrow">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Smartphone size={13} />
            手机端安装与微信读书联动向导
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px' }}>
          <div
            style={{
              padding: '9px 10px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: '3px' }}>
              Android（Chrome 浏览器 · 截屏分享直达）
            </div>
            <div style={{ color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              用 Chrome 打开手机端网址 → 右上角菜单点「添加到主屏幕」安装。以后在微信读书截屏点「分享」，可直接选中「知脉伴读」带图进拆解。
            </div>
          </div>

          <div
            style={{
              padding: '9px 10px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: '3px' }}>
              iPhone / iPad（Safari + 轻点背面快捷指令）
            </div>
            <div style={{ color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '6px' }}>
              1）Safari 打开手机端网址 → 分享 →「添加到主屏幕」；
              <br />
              2）在系统「快捷指令」新建指令：获取剪贴板 → 对剪贴板进行 URL 编码 → 打开下方链接（拼接编码后文本），并绑定「设置 → 辅助功能 → 轻点背面两下」。
            </div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <input
                id="ios-shortcut-url-template"
                type="text"
                readOnly
                className="input-control"
                style={{ fontSize: '12px', fontFamily: 'var(--font-mono)' }}
                value={shortcutTemplateUrl}
              />
              <button
                id="btn-copy-shortcut-url"
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flexShrink: 0 }}
                onClick={handleCopyShortcutUrl}
              >
                {copiedShortcut ? <Check size={13} /> : <Copy size={13} />}
                {copiedShortcut ? '已复制' : '复制'}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
