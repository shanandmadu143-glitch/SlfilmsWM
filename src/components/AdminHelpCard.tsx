import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bug,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Copy,
  FolderOpen,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  fetchAdminNewIdeas,
  generateCodeAwareAdminPrompt,
} from '../services/geminiService';
import {
  addGeneratedNewIdeas,
  addManualFixNote,
  addManualNewIdea,
  clearAdminHelpFolder,
  groupAdminHelpByFolder,
  loadAdminHelpEntries,
  pruneCompletedNewIdeas,
  removeAdminHelpEntry,
  toggleAdminHelpEntryCompleted,
  updateAdminHelpEntryPrompt,
  type AdminErrorFolder,
  type AdminFixFolder,
  type AdminHelpEntry,
  type AdminHelpFolder,
} from '../utils/adminHelp';

type NavView =
  | { level: 'root' }
  | { level: 'error_hub' }
  | { level: 'fix_hub' }
  | { level: 'folder'; folder: AdminHelpFolder };

interface AdminHelpCardProps {
  onCopyText?: (text: string) => void;
}

const FOLDER_META: Record<
  AdminHelpFolder,
  {
    label: string;
    subtitleSi: string;
    emptySi: string;
    accentBorder: string;
    iconBg: string;
    iconColor: string;
  }
> = {
  error: {
    label: 'Error',
    subtitleSi: 'API, Network සහ System දෝෂ',
    emptySi: 'තවම Error කිසිවක් වාර්තා වී නැහැ. සියල්ල හොඳින් වැඩ කරනවා!',
    accentBorder: 'border-rose-500/30 hover:border-rose-400/55',
    iconBg: 'bg-rose-500/15',
    iconColor: 'text-rose-300',
  },
  bugs: {
    label: 'Bugs',
    subtitleSi: 'App එකේ Logic සහ දත්ත කියවීමේ දෝෂ',
    emptySi: 'තවම Bug කිසිවක් හමු වී නැහැ.',
    accentBorder: 'border-amber-500/30 hover:border-amber-400/55',
    iconBg: 'bg-amber-500/15',
    iconColor: 'text-amber-300',
  },
  issue: {
    label: 'Issue',
    subtitleSi: 'අවසර, සැකසුම් සහ Login ගැටලු',
    emptySi: 'තවම Issue කිසිවක් වාර්තා වී නැහැ.',
    accentBorder: 'border-sky-500/30 hover:border-sky-400/55',
    iconBg: 'bg-sky-500/15',
    iconColor: 'text-sky-300',
  },
  new: {
    label: 'New',
    subtitleSi: 'අලුතින් එකතු කළ හැකි හොඳ අදහස් සහ Prompts',
    emptySi: 'තවම අලුත් අදහස් නැහැ.',
    accentBorder: 'border-emerald-500/30 hover:border-emerald-400/55',
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-300',
  },
  fix: {
    label: 'Fix',
    subtitleSi: 'වැරදි පිළිතුරු, අඩුපාඩු සහ නොහැකි වූ දේවල්',
    emptySi: 'තවම Fix කළ යුතු වැරදි පිළිතුරක් හෝ අඩුපාඩුවක් වාර්තා වී නැහැ.',
    accentBorder: 'border-violet-500/30 hover:border-violet-400/55',
    iconBg: 'bg-violet-500/15',
    iconColor: 'text-violet-300',
  },
};

function FolderIcon({ folder, className = 'h-4 w-4' }: { folder: AdminHelpFolder; className?: string }) {
  if (folder === 'error') return <AlertTriangle className={className} aria-hidden="true" />;
  if (folder === 'bugs') return <Bug className={className} aria-hidden="true" />;
  if (folder === 'issue') return <ShieldAlert className={className} aria-hidden="true" />;
  if (folder === 'new') return <Lightbulb className={className} aria-hidden="true" />;
  return <Wrench className={className} aria-hidden="true" />;
}

export function AdminHelpCard({ onCopyText }: AdminHelpCardProps) {
  const [entries, setEntries] = useState<AdminHelpEntry[]>(() => loadAdminHelpEntries());
  const [nav, setNav] = useState<NavView>({ level: 'root' });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [upgradingEntryId, setUpgradingEntryId] = useState<string | null>(null);
  const [manualText, setManualText] = useState('');
  const [manualPrompt, setManualPrompt] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [isRefreshingIdeas, setIsRefreshingIdeas] = useState(false);
  const [refreshErrorSi, setRefreshErrorSi] = useState<string | null>(null);
  const [refreshNoticeSi, setRefreshNoticeSi] = useState<string | null>(null);

  const grouped = useMemo(() => groupAdminHelpByFolder(entries), [entries]);
  const totalErrorsHub = grouped.error.length + grouped.bugs.length + grouped.issue.length;
  const totalFixHub = grouped.new.length + grouped.fix.length;

  const handleRefreshIdeasFromAi = async () => {
    if (isRefreshingIdeas) return;
    setIsRefreshingIdeas(true);
    setRefreshErrorSi(null);
    setRefreshNoticeSi(null);
    // Remove ideas marked as completed/built while keeping every unbuilt idea intact
    const { entries: afterPrune, removedCount } = pruneCompletedNewIdeas();
    setEntries(afterPrune);
    const remainingTitles = afterPrune
      .filter((item) => item.folder === 'new')
      .map((item) => item.titleSi);
    try {
      const ideas = await fetchAdminNewIdeas(remainingTitles, 'si');
      const { entries: nextEntries, addedCount } = addGeneratedNewIdeas(ideas);
      setEntries(nextEntries);
      if (removedCount > 0 && addedCount > 0) {
        setRefreshNoticeSi(
          `සාදා අවසන් අදහස් ${removedCount}ක් ඉවත් කළා · අලුත් අදහස් ${addedCount}ක් එකතු කළා!`
        );
      } else if (removedCount > 0) {
        setRefreshNoticeSi(`සාදා අවසන් අදහස් ${removedCount}ක් ඉවත් කළා. සාදා නැති අදහස් එලෙසම තබා ඇත.`);
      } else if (addedCount > 0) {
        setRefreshNoticeSi(`අලුත් අදහස් ${addedCount}ක් එකතු කළා! (සාදා නැති පැරණි අදහස් එලෙසම තබා ඇත)`);
      } else {
        setRefreshNoticeSi('අලුත් අදහස් දැනටමත් යාවත්කාලීනයි.');
      }
      window.setTimeout(() => setRefreshNoticeSi(null), 5000);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'අන්තර්ජාල සම්බන්ධතාවය පරීක්ෂා කරන්න. ස්වයංක්‍රීයව 2 වතාවක් උත්සාහ කළත් අලුත් අදහස් ලබාගැනීමට නොහැකි වුණා. Wi-Fi හෝ Mobile Data බලා නැවත උත්සාහ කරන්න.';
      setRefreshErrorSi(
        removedCount > 0
          ? `සාදා අවසන් අදහස් ${removedCount}ක් ඉවත් කළා. ${msg}`
          : msg
      );
    } finally {
      setIsRefreshingIdeas(false);
    }
  };

  const handleHeaderRefresh = () => {
    if (nav.level === 'folder' && nav.folder === 'new') {
      void handleRefreshIdeasFromAi();
      return;
    }
    setRefreshErrorSi(null);
    setRefreshNoticeSi(null);
    setEntries(loadAdminHelpEntries());
  };

  const handleCopyPrompt = async (entry: AdminHelpEntry) => {
    try {
      await navigator.clipboard.writeText(entry.aiStudioPromptSi);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = entry.aiStudioPromptSi;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(entry.id);
    onCopyText?.(entry.aiStudioPromptSi);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === entry.id ? null : prev));
    }, 1800);
  };

  const handleRemove = (id: string) => {
    setEntries(removeAdminHelpEntry(id));
  };

  const handleToggleCompleted = (id: string) => {
    setEntries(toggleAdminHelpEntryCompleted(id));
  };

  const handleUpgradePromptCodeAware = async (entry: AdminHelpEntry) => {
    if (upgradingEntryId) return;
    setUpgradingEntryId(entry.id);
    setRefreshErrorSi(null);
    setRefreshNoticeSi(null);
    try {
      const upgraded = await generateCodeAwareAdminPrompt({
        folder: entry.folder,
        titleSi: entry.titleSi,
        explanationSi: entry.explanationSi,
        rawError: entry.rawError,
        userPrompt: entry.userPrompt,
        uiLang: 'si',
      });
      setEntries(
        updateAdminHelpEntryPrompt(entry.id, upgraded.aiStudioPromptSi, upgraded.matchedFiles)
      );
      setRefreshNoticeSi('සැබෑ කේත ගොනු අනුව නිවැරදි AI Studio Prompt එක යාවත්කාලීන කළා!');
      window.setTimeout(() => setRefreshNoticeSi(null), 4000);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Code-aware Prompt එක සෑදීමට නොහැකි වුණා. නැවත උත්සාහ කරන්න.';
      setRefreshErrorSi(msg);
    } finally {
      setUpgradingEntryId(null);
    }
  };

  const handleClearFolder = (folder: AdminHelpFolder) => {
    setEntries(clearAdminHelpFolder(folder));
  };

  const handleAddManual = (folder: AdminFixFolder) => {
    const clean = manualText.trim();
    if (!clean) return;
    if (folder === 'fix') {
      setEntries(addManualFixNote({ issueText: clean, userPrompt: manualPrompt.trim() || undefined }));
    } else {
      setEntries(addManualNewIdea({ titleSi: clean, explanationSi: manualPrompt.trim() || clean }));
    }
    setManualText('');
    setManualPrompt('');
    setShowAddForm(false);
  };

  const handleBack = () => {
    setRefreshErrorSi(null);
    setRefreshNoticeSi(null);
    if (nav.level === 'folder') {
      setShowAddForm(false);
      if (nav.folder === 'error' || nav.folder === 'bugs' || nav.folder === 'issue') {
        setNav({ level: 'error_hub' });
      } else {
        setNav({ level: 'fix_hub' });
      }
      return;
    }
    setNav({ level: 'root' });
  };

  const activeFolderList =
    nav.level === 'folder' ? grouped[nav.folder] : [];

  return (
    <div
      data-testid="admin-help-card"
      className="w-full rounded-2xl border border-[#7AA2FF]/30 bg-[#0E1118] p-4 shadow-lg space-y-4"
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {nav.level !== 'root' && (
            <button
              type="button"
              data-testid="admin-help-back-btn"
              onClick={handleBack}
              aria-label="ආපසු"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1A1F2B] text-slate-300 transition-colors hover:bg-[#252C3D] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/20 text-[#7AA2FF]">
            <Wrench className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-white">
              {nav.level === 'root'
                ? 'Admin Help'
                : nav.level === 'error_hub'
                  ? 'Admin Help / Error'
                  : nav.level === 'fix_hub'
                    ? 'Admin Help / Fix'
                    : `Admin Help / ${FOLDER_META[nav.folder].label}`}
            </h3>
            <p className="font-sinhala truncate text-[11px] text-slate-400">
              {nav.level === 'root'
                ? 'දෝෂ, වැරදි පිළිතුරු සහ AI Studio සිංහල Prompts'
                : nav.level === 'error_hub'
                  ? 'Error, Bugs සහ Issue folder 3'
                  : nav.level === 'fix_hub'
                    ? 'New අදහස් සහ Fix වාර්තා folder 2'
                    : FOLDER_META[nav.folder].subtitleSi}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="admin-help-refresh-btn"
          disabled={isRefreshingIdeas}
          onClick={handleHeaderRefresh}
          className="font-sinhala inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#171C26] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-[#7AA2FF]/45 hover:text-white disabled:opacity-60"
        >
          {isRefreshingIdeas ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7AA2FF]" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {nav.level === 'folder' && nav.folder === 'new'
              ? isRefreshingIdeas
                ? 'අදහස් හදමින්...'
                : 'අලුත් අදහස්'
              : 'Refresh'}
          </span>
        </button>
      </div>

      {/* ROOT: Two top-level folders (Error & Fix) */}
      {nav.level === 'root' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            data-testid="admin-folder-error-hub"
            onClick={() => setNav({ level: 'error_hub' })}
            className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-[#151218] p-4 text-left transition-colors hover:border-rose-400/55 hover:bg-[#1C151D]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
                <FolderOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">Error</div>
                <div className="font-sinhala mt-0.5 text-[11px] text-slate-400">
                  Error · Bugs · Issue ({totalErrorsHub})
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="admin-folder-fix-hub"
            onClick={() => setNav({ level: 'fix_hub' })}
            className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-[#101818] p-4 text-left transition-colors hover:border-emerald-400/55 hover:bg-[#142220]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">Fix</div>
                <div className="font-sinhala mt-0.5 text-[11px] text-slate-400">
                  New · Fix ({totalFixHub})
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ERROR HUB: 3 Subfolders (Error, Bugs, Issue) */}
      {nav.level === 'error_hub' && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {(['error', 'bugs', 'issue'] as AdminErrorFolder[]).map((folderKey) => {
            const meta = FOLDER_META[folderKey];
            const count = grouped[folderKey].length;
            return (
              <button
                key={folderKey}
                type="button"
                data-testid={`admin-subfolder-${folderKey}`}
                onClick={() => setNav({ level: 'folder', folder: folderKey })}
                className={`flex flex-col items-start gap-2.5 rounded-2xl border bg-[#141821] p-3.5 text-left transition-colors ${meta.accentBorder}`}
              >
                <div className="flex w-full items-center justify-between">
                  <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${meta.iconBg} ${meta.iconColor}`}>
                    <FolderIcon folder={folderKey} className="h-4 w-4" />
                  </div>
                  <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-xs font-semibold text-slate-200 tabular-nums">
                    {count}
                  </span>
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">{meta.label}</div>
                  <p className="font-sinhala mt-0.5 text-[11px] leading-snug text-slate-400">
                    {meta.subtitleSi}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* FIX HUB: 2 Subfolders (New, Fix) */}
      {nav.level === 'fix_hub' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(['new', 'fix'] as AdminFixFolder[]).map((folderKey) => {
            const meta = FOLDER_META[folderKey];
            const count = grouped[folderKey].length;
            return (
              <button
                key={folderKey}
                type="button"
                data-testid={`admin-subfolder-${folderKey}`}
                onClick={() => setNav({ level: 'folder', folder: folderKey })}
                className={`flex items-center justify-between gap-3 rounded-2xl border bg-[#141821] p-4 text-left transition-colors ${meta.accentBorder}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBg} ${meta.iconColor}`}>
                    <FolderIcon folder={folderKey} className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{meta.label}</span>
                      <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-slate-200 tabular-nums">
                        {count}
                      </span>
                    </div>
                    <p className="font-sinhala mt-0.5 text-[11px] leading-snug text-slate-400">
                      {meta.subtitleSi}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      {/* SPECIFIC FOLDER VIEW */}
      {nav.level === 'folder' && (
        <div className="space-y-3" data-testid={`admin-folder-view-${nav.folder}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-sinhala text-xs font-medium text-slate-300 tabular-nums">
              වාර්තා {activeFolderList.length}
            </span>
            <div className="flex items-center gap-2">
              {(nav.folder === 'new' || nav.folder === 'fix') && (
                <button
                  type="button"
                  data-testid="admin-add-entry-toggle"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="font-sinhala inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {nav.folder === 'new' ? 'අලුත් අදහසක් එක් කරන්න' : 'වැරැද්දක් වාර්තා කරන්න'}
                  </span>
                </button>
              )}
              {(nav.folder === 'new'
                ? activeFolderList.length > 0
                : activeFolderList.some((e) => e.source !== 'curated')) && (
                <button
                  type="button"
                  onClick={() => handleClearFolder(nav.folder)}
                  className="font-sinhala inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#181C26] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>සියල්ල මකන්න</span>
                </button>
              )}
            </div>
          </div>

          {nav.folder === 'new' && refreshNoticeSi && (
            <div
              role="status"
              data-testid="admin-new-ideas-notice"
              className="font-sinhala flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11.5px] text-emerald-200"
            >
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>{refreshNoticeSi}</span>
            </div>
          )}

          {nav.folder === 'new' && refreshErrorSi && (
            <div
              role="alert"
              data-testid="admin-new-ideas-error"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-[11.5px] text-rose-200"
            >
              <p className="font-sinhala min-w-0 flex-1">{refreshErrorSi}</p>
              <button
                type="button"
                data-testid="admin-new-ideas-retry-btn"
                onClick={() => void handleRefreshIdeasFromAi()}
                className="font-sinhala inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>නැවත උත්සාහ කරන්න</span>
              </button>
            </div>
          )}

          {showAddForm && (nav.folder === 'new' || nav.folder === 'fix') && (
            <div className="space-y-2.5 rounded-xl border border-white/15 bg-[#141822] p-3">
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder={
                  nav.folder === 'new'
                    ? 'අලුත් අදහසේ මාතෘකාව...'
                    : 'වැරදි පිළිතුර හෝ සිදු නොවුණු දේ...'
                }
                className="font-sinhala h-9 w-full rounded-lg border border-white/10 bg-[#0D1017] px-3 text-xs text-white placeholder-slate-500 focus:border-[#7AA2FF] focus:outline-none"
              />
              <textarea
                rows={2}
                value={manualPrompt}
                onChange={(e) => setManualPrompt(e.target.value)}
                placeholder={
                  nav.folder === 'new'
                    ? 'සරල විස්තරයක් (AI Studio prompt එක ස්වයංක්‍රීයව හැදේ)...'
                    : 'ඔබ ඇසූ ප්‍රශ්නය හෝ විය යුතු නිවැරදි දේ...'
                }
                className="font-sinhala w-full rounded-lg border border-white/10 bg-[#0D1017] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#7AA2FF] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="font-sinhala rounded-lg border border-white/10 px-3 py-1.5 text-[11px] text-slate-300 hover:bg-white/5"
                >
                  අවලංගු කරන්න
                </button>
                <button
                  type="button"
                  data-testid="admin-save-entry-btn"
                  onClick={() => handleAddManual(nav.folder as AdminFixFolder)}
                  className="font-sinhala rounded-lg bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  සුරකින්න
                </button>
              </div>
            </div>
          )}

          {activeFolderList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#12151C] p-6 text-center">
              <p className="font-sinhala text-xs text-slate-400">
                {FOLDER_META[nav.folder].emptySi}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activeFolderList.map((entry) => {
                const isCopied = copiedId === entry.id;
                const isNewFolder = entry.folder === 'new';
                const isCompleted = Boolean(entry.completed);
                const canDelete = isNewFolder || entry.source !== 'curated';
                return (
                  <div
                    key={entry.id}
                    data-testid={`admin-entry-${entry.id}`}
                    className={`space-y-2.5 rounded-xl border p-3.5 transition-colors ${
                      isCompleted
                        ? 'border-emerald-500/35 bg-[#0F1A18]'
                        : 'border-white/10 bg-[#131720]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4
                            className={`font-sinhala text-xs font-semibold ${
                              isCompleted ? 'text-emerald-200 line-through decoration-emerald-400/70' : 'text-white'
                            }`}
                          >
                            {entry.titleSi}
                          </h4>
                          {isCompleted && (
                            <span className="font-sinhala rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              සාදා අවසන්
                            </span>
                          )}
                          {entry.count > 1 && (
                            <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 tabular-nums">
                              ×{entry.count}
                            </span>
                          )}
                        </div>
                        <p className="font-sinhala text-[11.5px] leading-relaxed text-slate-300">
                          {entry.explanationSi}
                        </p>
                        {entry.userPrompt && (
                          <p className="font-sinhala text-[10.5px] text-slate-400">
                            ඔබේ ඉල්ලීම: “{entry.userPrompt}”
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {isNewFolder && (
                          <button
                            type="button"
                            data-testid={`admin-toggle-done-${entry.id}`}
                            onClick={() => handleToggleCompleted(entry.id)}
                            aria-label={isCompleted ? 'සාදා නැති ලෙස සලකුණු කරන්න' : 'සාදා අවසන් ලෙස සලකුණු කරන්න'}
                            title={isCompleted ? 'සාදා නැති ලෙස වෙනස් කරන්න' : 'සාදා අවසන් (Refresh හිදී ඉවත් වේ)'}
                            className={`font-sinhala inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-medium transition-colors ${
                              isCompleted
                                ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                : 'border-white/12 bg-white/[0.04] text-slate-300 hover:border-emerald-400/40 hover:text-emerald-200'
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span className="hidden sm:inline">{isCompleted ? 'අවසන්' : 'සාදා අවසන්?'}</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            data-testid={`admin-delete-entry-${entry.id}`}
                            onClick={() => handleRemove(entry.id)}
                            aria-label="අදහස ඉවත් කරන්න"
                            title="ඉවත් කරන්න"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Ready-to-copy Sinhala AI Studio prompt */}
                    <div className="space-y-2 rounded-lg border border-[#7AA2FF]/25 bg-[#0C1018] p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-sinhala text-[10.5px] font-semibold text-[#8AB4F8]">
                          AI Studio සිංහල Prompt
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`admin-codeaware-prompt-${entry.id}`}
                            disabled={upgradingEntryId === entry.id}
                            onClick={() => void handleUpgradePromptCodeAware(entry)}
                            className="font-sinhala inline-flex items-center gap-1 rounded-md border border-indigo-400/35 bg-indigo-500/15 px-2 py-1 text-[10.5px] font-medium text-indigo-200 transition-colors hover:bg-indigo-500/30 disabled:opacity-50"
                          >
                            {upgradingEntryId === entry.id ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                <span>සකසමින්...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="h-3 w-3" aria-hidden="true" />
                                <span>කේතය අනුව හදන්න</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            data-testid={`admin-copy-prompt-${entry.id}`}
                            onClick={() => void handleCopyPrompt(entry)}
                            className={`font-sinhala inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                              isCopied
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                            }`}
                          >
                            {isCopied ? (
                              <>
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>Copy වුණා!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>Copy Prompt</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      {entry.matchedFiles && entry.matchedFiles.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {entry.matchedFiles.map((filePath) => (
                            <span
                              key={filePath}
                              className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-code text-[10px] text-slate-300"
                            >
                              {filePath}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="font-sinhala whitespace-pre-wrap text-[11px] leading-relaxed text-slate-200">
                        {entry.aiStudioPromptSi}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
