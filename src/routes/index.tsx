import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { save as saveDialog, open as openDialog } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { listen } from "@tauri-apps/api/event";
import { PanelGroup, Panel, type ImperativePanelHandle } from "react-resizable-panels";
import { TopBar } from "@/components/cirrus/TopBar";
import { Sidebar } from "@/components/cirrus/Sidebar";
import { FilePane } from "@/components/cirrus/FilePane";
import { BottomPanel } from "@/components/cirrus/BottomPanel";
import { ConnectSheet } from "@/components/cirrus/ConnectSheet";
import { WindowFrame } from "@/components/cirrus/WindowFrame";
import { VHandle, HHandle } from "@/components/cirrus/Resize";
import { ConfirmDialog } from "@/components/cirrus/ConfirmDialog";
import { PromptDialog } from "@/components/cirrus/PromptDialog";
import { ConflictDialog, type ConflictChoice, type ConflictResolution } from "@/components/cirrus/ConflictDialog";
import { ContextMenu } from "@/components/cirrus/ContextMenu";
import { SettingsPage } from "@/components/cirrus/settings/SettingsPage";
import { useSettings, useShowThemeButton } from "@/lib/cirrus/settings";
import { Icon } from "@/components/nova/Icon";
import { ICON_BUTTON } from "@/components/nova/button-classes";
import type { FileNode } from "@/lib/cirrus/types";
import { useConnections } from "@/hooks/use-connections";
import { useAppShortcuts } from "@/hooks/use-shortcut";
import { tipKey } from "@/lib/cirrus/shortcuts";
import { useUpdater } from "@/lib/cirrus/updater";
import { api } from "@/lib/cirrus/ipc";
import { enqueueTransfers, onTransferSettled, type NewTransferJob } from "@/lib/cirrus/transfers";
import { toast } from "@/lib/cirrus/toast";
import {
  type Connection,
  isS3Family,
  KIND_LABEL,
  type ObjectEntry,
  type LocalEntry,
} from "@/lib/cirrus/types";

export const Route = createFileRoute("/")({
  component: Index,
});

type Side = "local" | "remote";

function Index() {
  const { items: connections, refresh, remove: removeConnection, loading: connectionsLoading, error: connectionsError } = useConnections();
  // The connection the dialog edits; null for a new one.
  const [editing, setEditing] = useState<Connection | null>(null);

  // `activeId` = the connected session (drives the remote pane). `selectedId` =
  // the merely-highlighted row. Single click selects; an explicit Connect
  // (double-click / context menu) is what opens a session — so clicking around
  // the sidebar never reconnects, and switching selection never disconnects.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connMenu, setConnMenu] = useState<{ c: Connection; x: number; y: number } | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirm, setConfirm] = useState<{
    title: string;
    message?: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  const [prompt, setPrompt] = useState<{
    title: string;
    label?: string;
    initialValue?: string;
    placeholder?: string;
    confirmLabel?: string;
    selectTo?: number;
    onSubmit: (value: string) => void;
  } | null>(null);
  const [conflict, setConflict] = useState<{ name: string; where: string; remaining: number } | null>(null);
  const conflictResolver = useRef<((r: ConflictResolution) => void) | null>(null);
  const [focusedSide, setFocusedSide] = useState<Side>("local");
  const [settings] = useSettings();
  const showThemeButton = useShowThemeButton();
  const updateNews = useUpdater().hasNews;
  const tips = {
    refresh: `Refresh (${tipKey("refresh")})`,
    search: `Search (${tipKey("focusSearch")})`,
    settings: `Settings (${tipKey("openSettings")})`,
  };

  // The bottom panel collapses to its 53px header: react-resizable-panels
  // sizes in percent, so the collapsed size follows the column's height.
  const bottomRef = useRef<ImperativePanelHandle>(null);
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [mainHeight, setMainHeight] = useState(700);
  useEffect(() => {
    const measure = () => setMainHeight(Math.max(200, window.innerHeight - 53 - 15));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const bottomCollapsedPct = (53 / mainHeight) * 100;
  const onMainLayout = useCallback(() => {}, []);

  // Search box text — live-filters the focused pane by name.
  const [searchQuery, setSearchQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  // Recursive remote search results (a flat snapshot for `term`), or null when browsing.
  const [remoteSearch, setRemoteSearch] = useState<{ term: string; results: FileNode[] } | null>(null);
  const [remoteSearching, setRemoteSearching] = useState(false);

  const clearSearch = useCallback(() => {
    setSearchQuery("");
    setRemoteSearch(null);
  }, []);

  // Remote: single canonical path.
  // S3-family: "bucket/key/prefix" (no leading slash). Empty = list buckets.
  // SFTP/FTP: "/absolute/path" or "" for the server's default.
  const [remotePath, setRemotePath] = useState("");
  const [remoteFiles, setRemoteFiles] = useState<FileNode[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);

  // Local
  const [localCwd, setLocalCwd] = useState<string>("");
  const [localFiles, setLocalFiles] = useState<FileNode[]>([]);
  const [localLoading, setLocalLoading] = useState(false);

  const active = useMemo<Connection | null>(
    () => connections.find((c) => c.id === activeId) ?? null,
    [activeId, connections],
  );

  // Single click: highlight only — no network, no disconnect of the current session.
  const selectConnection = useCallback((c: Connection) => setSelectedId(c.id), []);
  // Explicit connect (double-click / context menu): open and pool the live
  // session, then show it as active. Auth/host-key/network errors surface here
  // instead of failing silently on the first list.
  const connectConnection = useCallback(async (c: Connection) => {
    setSelectedId(c.id);
    if (c.id === activeId) {
      // Reconnect: drop the stale session first so connect() opens a fresh one.
      await api.disconnect(c.id).catch(() => {});
      setActiveId(null);
    }
    setConnectingId(c.id);
    try {
      await api.connect(c.id);
      setActiveId(c.id);
    } catch (e) {
      toast.error(`Couldn't connect to ${c.name}`, e);
    } finally {
      setConnectingId((id) => (id === c.id ? null : id));
    }
  }, [activeId]);
  const disconnectConnection = useCallback(async () => {
    const id = activeId;
    setActiveId(null);
    if (id) await api.disconnect(id).catch(() => {});
  }, [activeId]);

  // The server (or a network drop) can close a pooled session mid-use; the
  // backend evicts it and emits `disconnected`. Clear the active connection so
  // the UI matches reality rather than showing a dead session as connected.
  useEffect(() => {
    const un = listen<{ id: string; reason: string }>("disconnected", (e) => {
      setConnectingId((id) => (id === e.payload.id ? null : id));
      setActiveId((cur) => {
        if (cur !== e.payload.id) return cur;
        toast.warning("Disconnected", e.payload.reason || "The server closed the connection");
        return null;
      });
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (localCwd) return;
    api.fsHome().then(setLocalCwd).catch((e) => toast.error("Couldn't open Home", e));
  }, [localCwd]);

  // Reset the remote path whenever the active connection changes.
  useEffect(() => {
    clearSearch();
    if (!active) {
      setRemotePath("");
      return;
    }
    setRemotePath(initialRemotePath(active));
  }, [active?.id]);

  // Clearing the box exits recursive-search mode.
  useEffect(() => {
    if (!searchQuery.trim()) setRemoteSearch(null);
  }, [searchQuery]);

  const refreshLocal = useCallback(async () => {
    if (!localCwd) return;
    setLocalLoading(true);
    try {
      const list = await api.fsList(localCwd, settings.showHidden);
      setLocalFiles(list.map(localToFileNode));
    } catch (e) {
      toast.error("Couldn't open folder", e);
      setLocalFiles([]);
    } finally {
      setLocalLoading(false);
    }
  }, [localCwd, settings.showHidden]);

  const refreshRemote = useCallback(async () => {
    setRemoteFiles([]);
    if (!active) return;
    setRemoteLoading(true);
    try {
      const objs = await api.remoteList(active.id, remotePath);
      setRemoteFiles(objs.map(objectToFileNode));
    } catch (e) {
      toast.error("Couldn't open remote folder", e);
    } finally {
      setRemoteLoading(false);
    }
  }, [active, remotePath]);

  useEffect(() => {
    refreshLocal();
  }, [refreshLocal]);
  useEffect(() => {
    refreshRemote();
  }, [refreshRemote]);

  // Refresh the affected pane once transfers land. Debounced so a burst of
  // completions triggers a single reload rather than one per file.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const un = onTransferSettled((t) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (t.direction === "up") refreshRemote();
        else refreshLocal();
      }, 300);
    });
    return () => {
      un();
      clearTimeout(timer);
    };
  }, [refreshLocal, refreshRemote]);

  // --- Local navigation ---
  const localPath = useMemo(() => splitLocalPath(localCwd), [localCwd]);
  const onLocalNavigate = (_seg: string, index: number) => {
    if (!localCwd) return;
    setSearchQuery("");
    const segs = splitLocalPath(localCwd);
    setLocalCwd(joinLocalPath(segs.slice(0, index + 1)));
  };
  const onLocalOpenFolder = (folderName: string) => {
    setSearchQuery("");
    const sep = localCwd.includes("\\") ? "\\" : "/";
    setLocalCwd(`${localCwd.replace(/[/\\]+$/, "")}${sep}${folderName}`);
  };
  const goLocalParent = async () => {
    if (!localCwd) return;
    setSearchQuery("");
    const p = await api.fsParent(localCwd);
    if (p && p !== localCwd) setLocalCwd(p);
  };

  // --- Remote navigation ---
  const remoteSegments = useMemo(
    () => splitRemotePath(active, remotePath),
    [active, remotePath],
  );
  const onRemoteOpenFolder = (folderName: string) => {
    // In search mode `folderName` is a path relative to the search root, which
    // joinRemoteSegment reconstructs into the correct absolute path.
    setRemotePath((p) => joinRemoteSegment(active, p, folderName));
    clearSearch();
  };
  const onRemoteNavigate = (_seg: string, index: number) => {
    if (remoteSearch) {
      clearSearch();
      return;
    }
    setRemotePath(remoteFromSegments(active, remoteSegments.slice(0, index + 1)));
  };
  const goRemoteParent = () => {
    if (remoteSearch) {
      clearSearch();
      return;
    }
    if (remoteSegments.length === 0) return;
    setRemotePath(remoteFromSegments(active, remoteSegments.slice(0, -1)));
  };

  const runRemoteSearch = useCallback(async () => {
    if (!active) return;
    const q = searchQuery.trim();
    if (!q) {
      setRemoteSearch(null);
      return;
    }
    setRemoteSearching(true);
    try {
      const objs = await api.remoteSearch(active.id, remotePath, q);
      setRemoteSearch({ term: q, results: objs.map(objectToFileNode) });
    } catch (e) {
      toast.error("Couldn't search", e);
    } finally {
      setRemoteSearching(false);
    }
  }, [active, remotePath, searchQuery]);

  // --- Actions ---

  // Prompt for one conflict and resolve when the dialog reports the choice.
  const askConflict = useCallback(
    (name: string, where: string, remaining: number): Promise<ConflictResolution> =>
      new Promise((resolve) => {
        conflictResolver.current = (r) => {
          setConflict(null);
          conflictResolver.current = null;
          resolve(r);
        };
        setConflict({ name, where, remaining });
      }),
    [],
  );

  // Pre-flight: for every candidate whose target already exists, ask the user
  // (or apply a remembered choice) and turn it into the final job — replacing,
  // renaming for keep-both, or dropping for skip. Conflict-free jobs pass through.
  const resolveConflicts = useCallback(
    async (cands: Candidate[], where: string): Promise<NewTransferJob[]> => {
      const out: NewTransferJob[] = cands.filter((c) => !c.exists).map((c) => c.job);
      const conflicts = cands.filter((c) => c.exists);
      let applyAll: ConflictChoice | null = null;
      for (let i = 0; i < conflicts.length; i++) {
        const c = conflicts[i];
        let choice: ConflictChoice | null = applyAll;
        if (!choice) {
          const r = await askConflict(c.job.name, where, conflicts.length - i - 1);
          choice = r.choice;
          if (r.applyToAll) applyAll = choice;
        }
        if (choice === "skip") continue;
        out.push(choice === "replace" ? c.job : keepBothJob(c.job, c.isDir));
      }
      return out;
    },
    [askConflict],
  );

  const uploadFiles = async (fs: FileNode[]) => {
    if (!active) return;
    const sep = localCwd.includes("\\") ? "\\" : "/";
    const serial = !active.caps?.multipart;
    const cands: Candidate[] = [];
    for (const f of fs) {
      const src = `${localCwd.replace(/[/\\]+$/, "")}${sep}${f.name}`;
      const dest = joinRemoteSegment(active, remotePath, f.name);
      const isDir = f.kind === "folder";
      cands.push({
        job: { connectionId: active.id, direction: "up", src, dest, name: f.name, serial },
        isDir,
        exists: await existsRemote(active.id, dest, isDir),
      });
    }
    queue(await resolveConflicts(cands, "the remote folder"));
  };

  // Upload arbitrary local files/folders (from a picker) into the active remote
  // folder. `directory` is what the picker offered, so we know how to probe.
  const uploadPaths = async (srcPaths: string[], directory: boolean) => {
    if (!active) return;
    const serial = !active.caps?.multipart;
    const cands: Candidate[] = [];
    for (const src of srcPaths) {
      const name = src.split(/[\\/]/).filter(Boolean).pop();
      if (!name) continue;
      const dest = joinRemoteSegment(active, remotePath, name);
      cands.push({
        job: { connectionId: active.id, direction: "up", src, dest, name, serial },
        isDir: directory,
        exists: await existsRemote(active.id, dest, directory),
      });
    }
    queue(await resolveConflicts(cands, "the remote folder"));
  };

  // The top bar's Upload menu: files or a folder, since one native dialog
  // can't offer both at once.
  const pickAndUpload = async (directory: boolean) => {
    if (!active) return;
    const picked = await openDialog({ directory, multiple: true });
    if (!picked) return;
    await uploadPaths(Array.isArray(picked) ? picked : [picked], directory);
  };

  const downloadFiles = async (fs: FileNode[]) => {
    if (!active) return;
    const files = fs.filter((f) => f.kind === "file");
    if (files.length === 0) return;
    const serial = !active.caps?.multipart;

    let baseDir = settings.defaultDownloadDir;
    // Single file with no default dir: the native Save dialog picks the exact
    // path (and confirms overwrite itself), so no separate conflict pre-flight.
    if (files.length === 1 && !baseDir) {
      const dest = await saveDialog({ defaultPath: baseName(files[0].name) });
      if (!dest) return;
      const src = joinRemoteSegment(active, remotePath, files[0].name);
      queue([{ connectionId: active.id, direction: "down", src, dest, name: files[0].name, serial }]);
      return;
    }
    if (!baseDir) {
      const picked = await openDialog({ directory: true, multiple: false });
      if (typeof picked !== "string") return;
      baseDir = picked;
    }
    const dirSep = baseDir.includes("\\") ? "\\" : "/";
    const cands: Candidate[] = [];
    for (const f of files) {
      const src = joinRemoteSegment(active, remotePath, f.name);
      const dest = `${baseDir.replace(/[/\\]+$/, "")}${dirSep}${baseName(f.name)}`;
      cands.push({
        job: { connectionId: active.id, direction: "down", src, dest, name: f.name, serial },
        isDir: false,
        exists: await existsLocal(dest),
      });
    }
    queue(await resolveConflicts(cands, "this folder"));
  };

  const deleteRemote = (fs: FileNode[]) => {
    if (!active) return;
    setConfirm({
      title: fs.length === 1 ? `Delete ${fs[0].name}?` : `Delete ${fs.length} items?`,
      message: "You can't undo this.",
      confirmLabel: fs.length === 1 ? "Delete" : `Delete ${fs.length} items`,
      onConfirm: async () => {
        setConfirm(null);
        let count = 0;
        for (const f of fs) {
          const target = joinRemoteSegment(active, remotePath, f.name);
          try {
            // Folders delete recursively (S3 batch-deletes the prefix; SFTP/FTP
            // walk the tree); files use the single-object delete.
            if (f.kind === "folder") await api.remoteDeleteDir(active.id, target);
            else await api.remoteDelete(active.id, target);
            count++;
          } catch (e) {
            toast.error(`Couldn't delete ${f.name}`, e);
          }
        }
        if (count > 0) toast.success(count === 1 ? `Deleted ${fs[0].name}` : `Deleted ${count} items`);
        refreshRemote();
      },
    });
  };

  // Delete a saved connection (the sidebar row's trash icon). The
  // connection's session closes first if it's the open one.
  const deleteConnection = (c: Connection) => {
    setConfirm({
      title: `Delete ${c.name}?`,
      message: "You can't undo this.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        setConfirm(null);
        try {
          if (c.id === activeId) await disconnectConnection();
          if (c.id === selectedId) setSelectedId(null);
          await removeConnection(c.id);
          toast.success(`Deleted ${c.name}`);
        } catch (e) {
          toast.error(`Couldn't delete ${c.name}`, e);
        }
      },
    });
  };

  // Create a new folder under the current remote path.
  const newRemoteFolder = () => {
    if (!active) return;
    setPrompt({
      title: "New folder",
      placeholder: "Folder name",
      confirmLabel: "Create",
      onSubmit: async (name) => {
        setPrompt(null);
        const target = joinRemoteSegment(active, remotePath, name);
        try {
          await api.remoteMkdir(active.id, target);
          toast.success("Folder created");
          refreshRemote();
        } catch (e) {
          toast.error("Couldn't create folder", e);
        }
      },
    });
  };

  const renameRemote = (f: FileNode) => {
    if (!active) return;
    const isDir = f.kind === "folder";
    setPrompt({
      title: `Rename ${f.name}`,
      initialValue: f.name,
      selectTo: stemLength(f),
      confirmLabel: "Rename",
      onSubmit: async (newName) => {
        setPrompt(null);
        if (newName === f.name) return;
        const from = joinRemoteSegment(active, remotePath, f.name);
        const to = joinRemoteSegment(active, remotePath, newName);
        try {
          await api.remoteRename(active.id, from, to, isDir);
          toast.success("Renamed");
          refreshRemote();
        } catch (e) {
          toast.error("Couldn't rename", e);
        }
      },
    });
  };

  const duplicateRemote = async (f: FileNode) => {
    if (!active) return;
    const isDir = f.kind === "folder";
    const dupName = duplicateName(f.name, isDir);
    const from = joinRemoteSegment(active, remotePath, f.name);
    const to = joinRemoteSegment(active, remotePath, dupName);
    try {
      await api.remoteCopy(active.id, from, to, isDir);
      toast.success("Duplicated");
      refreshRemote();
    } catch (e) {
      toast.error("Couldn't duplicate", e);
    }
  };

  const copyRemotePath = async (f: FileNode) => {
    if (!active) return;
    const target = joinRemoteSegment(active, remotePath, f.name);
    const full = displayRemoteFull(active, target);
    try {
      await writeText(full);
      toast.success("Path copied");
    } catch (e) {
      toast.error("Couldn't copy path", e);
    }
  };

  const copyLocalPath = async (f: FileNode) => {
    const sep = localCwd.includes("\\") ? "\\" : "/";
    const full = `${localCwd.replace(/[/\\]+$/, "")}${sep}${f.name}`;
    try {
      await writeText(full);
      toast.success("Path copied");
    } catch (e) {
      toast.error("Couldn't copy path", e);
    }
  };

  // --- Global shortcuts ---
  useAppShortcuts({
    newConnection: () => {
      setEditing(null);
      setConnectOpen(true);
    },
    refresh: () => {
      refreshLocal();
      refreshRemote();
    },
    openSettings: () => setSettingsOpen(true),
    focusSearch: () => searchRef.current?.focus(),
    focusLocal: () => setFocusedSide("local"),
    focusRemote: () => setFocusedSide("remote"),
    parentFolder: () => (focusedSide === "local" ? goLocalParent() : goRemoteParent()),
  });

  // --- Display (apply live filter to the focused pane) ---
  const localView = focusedSide === "local" ? filterByName(localFiles, searchQuery) : localFiles;
  const remoteView = remoteSearch
    ? remoteSearch.results
    : focusedSide === "remote"
      ? filterByName(remoteFiles, searchQuery)
      : remoteFiles;

  // At an S3 connection's top level the rows are buckets, not objects: folder
  // ops (new folder, rename, duplicate) don't apply there. Also off in
  // recursive-search mode, where row names are relative paths.
  const atBucketRoot = !!active?.caps?.virtualBuckets && !remotePath;
  const canFolderOps = !!active && !atBucketRoot && !remoteSearch;

  const remotePathLabel = remoteSearch
    ? {
        text: `Results for “${remoteSearch.term}”`,
        detail: `${remoteSearch.results.length} match${remoteSearch.results.length === 1 ? "" : "es"}`,
      }
    : atBucketRoot
      ? { text: "Buckets" }
      : undefined;

  const filtering = !!searchQuery.trim();
  const localEmpty = focusedSide === "local" && filtering ? { icon: "search" as const, text: "No matches" } : undefined;
  const remoteEmpty = !active
    ? { icon: "connect" as const, text: "Double-click a connection to open it" }
    : remoteSearch || (focusedSide === "remote" && filtering)
      ? { icon: "search" as const, text: "No matches" }
      : { icon: "folder" as const, text: "Empty folder" };

  const toggleSettings = () => {
    setSettingsOpen((o) => {
      // Settings › Connections may have added or removed some.
      if (o) refresh();
      return !o;
    });
  };

  return (
    <WindowFrame>
      <TopBar
        settingsOpen={settingsOpen}
        onToggleSettings={toggleSettings}
        settingsNews={updateNews}
        showThemeButton={showThemeButton}
        onRefresh={() => {
          refreshLocal();
          refreshRemote();
        }}
        canUpload={!!active && canFolderOps}
        onUploadFiles={() => pickAndUpload(false)}
        onUploadFolder={() => pickAndUpload(true)}
        search={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={() => {
          if (focusedSide === "remote") runRemoteSearch();
        }}
        searchRef={searchRef}
        searchPlaceholder={focusedSide === "remote" && active && !remoteSearch ? "Search, ↵ for subfolders" : "Search files"}
        searching={remoteSearching}
        onDisconnect={active ? disconnectConnection : undefined}
        tips={tips}
      />

      {settingsOpen ? (
        <SettingsPage onClose={toggleSettings} />
      ) : (
        <PanelGroup direction="horizontal" className="min-h-0 flex-1" autoSaveId="cirrus.shell">
          <Panel defaultSize={20} minSize={14} maxSize={45}>
            <Sidebar
              connections={connections}
              connectedId={activeId}
              selectedId={selectedId}
              connectingId={connectingId}
              onSelect={selectConnection}
              onClearSelection={() => setSelectedId(null)}
              onConnect={connectConnection}
              onContextMenu={(c, x, y) => setConnMenu({ c, x, y })}
              onNewConnection={() => {
                setEditing(null);
                setConnectOpen(true);
              }}
              onEdit={(c) => {
                setEditing(c);
                setConnectOpen(true);
              }}
              onDelete={deleteConnection}
              loading={connectionsLoading}
              error={connectionsError}
              onRetry={refresh}
            />
          </Panel>
          <VHandle />
          <Panel minSize={30}>
            <PanelGroup direction="vertical" autoSaveId="cirrus.main" onLayout={onMainLayout}>
              <Panel defaultSize={72} minSize={20}>
                <PanelGroup direction="horizontal" className="h-full" autoSaveId="cirrus.panes">
                  <Panel defaultSize={50} minSize={15}>
                    <FilePane
                      side="local"
                      name="Local"
                      nameTip={localCwd || undefined}
                      path={localPath}
                      onNavigate={onLocalNavigate}
                      onUp={goLocalParent}
                      files={localView}
                      loading={localLoading}
                      focused={focusedSide === "local"}
                      onFocus={() => setFocusedSide("local")}
                      onOpenFolder={onLocalOpenFolder}
                      onActivate={(f) => uploadFiles([f])}
                      onAction={uploadFiles}
                      actionDisabled={!canFolderOps}
                      onCopyPath={copyLocalPath}
                      empty={localEmpty}
                    />
                  </Panel>
                  <VHandle />
                  <Panel defaultSize={50} minSize={15}>
                    <FilePane
                      side="remote"
                      name={active?.name ?? "Remote"}
                      nameTip={active ? remoteTip(active) : undefined}
                      path={active ? remoteSegments : []}
                      pathLabel={remotePathLabel}
                      onNavigate={onRemoteNavigate}
                      onUp={goRemoteParent}
                      canUp={!!remoteSearch || remoteSegments.length > 1 || (!!active?.caps?.virtualBuckets && remoteSegments.length > 0 && !atBucketRoot)}
                      actions={
                        <button
                          type="button"
                          onClick={newRemoteFolder}
                          disabled={!canFolderOps}
                          className={ICON_BUTTON}
                          data-tip="New folder"
                          aria-label="New folder"
                        >
                          <Icon name="new_folder" className="text-[16px]" />
                        </button>
                      }
                      files={remoteView}
                      loading={remoteLoading || remoteSearching}
                      focused={focusedSide === "remote"}
                      onFocus={() => setFocusedSide("remote")}
                      onOpenFolder={onRemoteOpenFolder}
                      onActivate={(f) => downloadFiles([f])}
                      onAction={downloadFiles}
                      actionDisabled={!active}
                      onDelete={deleteRemote}
                      onCopyPath={copyRemotePath}
                      onRename={canFolderOps ? renameRemote : undefined}
                      onDuplicate={canFolderOps ? duplicateRemote : undefined}
                      canDuplicate={!!active?.caps?.serverSideCopy}
                      empty={remoteEmpty}
                    />
                  </Panel>
                </PanelGroup>
              </Panel>
              <HHandle />
              <Panel
                ref={bottomRef}
                defaultSize={28}
                minSize={12}
                maxSize={80}
                collapsible
                collapsedSize={bottomCollapsedPct}
                onCollapse={() => setBottomCollapsed(true)}
                onExpand={() => setBottomCollapsed(false)}
              >
                <BottomPanel
                  collapsed={bottomCollapsed}
                  onToggleCollapsed={() => {
                    const p = bottomRef.current;
                    if (!p) return;
                    if (p.isCollapsed()) p.expand();
                    else p.collapse();
                  }}
                />
              </Panel>
            </PanelGroup>
          </Panel>
        </PanelGroup>
      )}

      <ConnectSheet
        open={connectOpen}
        initial={editing}
        onClose={() => {
          setConnectOpen(false);
          setEditing(null);
        }}
        onSaved={async (c) => {
          await refresh();
          setSelectedId(c.id);
          // A new connection shows as active, as before; an edit keeps the
          // session as it was.
          if (!editing) setActiveId(c.id);
          setConnectOpen(false);
          setEditing(null);
          toast.success("Connection saved");
        }}
      />

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ""}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel ?? "Delete"}
        danger
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => setConfirm(null)}
      />

      <PromptDialog
        open={!!prompt}
        title={prompt?.title ?? ""}
        label={prompt?.label}
        initialValue={prompt?.initialValue}
        placeholder={prompt?.placeholder}
        confirmLabel={prompt?.confirmLabel}
        selectTo={prompt?.selectTo}
        onConfirm={(v) => prompt?.onSubmit(v)}
        onCancel={() => setPrompt(null)}
      />

      <ConflictDialog
        open={!!conflict}
        name={conflict?.name ?? ""}
        where={conflict?.where ?? ""}
        remaining={conflict?.remaining ?? 0}
        onResolve={(r) => conflictResolver.current?.(r)}
      />

      <ContextMenu
        open={!!connMenu}
        x={connMenu?.x ?? 0}
        y={connMenu?.y ?? 0}
        items={
          connMenu
            ? connMenu.c.id === activeId
              ? [
                  { type: "item", label: "Reconnect", icon: "connect", onClick: () => connectConnection(connMenu.c) },
                  { type: "item", label: "Disconnect", icon: "disconnect", onClick: disconnectConnection },
                ]
              : [{ type: "item", label: "Connect", icon: "connect", onClick: () => connectConnection(connMenu.c) }]
            : []
        }
        onClose={() => setConnMenu(null)}
      />
    </WindowFrame>
  );
}

function filterByName(list: FileNode[], query: string): FileNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((f) => f.name.toLowerCase().includes(q));
}

/** Last path segment, for both "/" and "\" separators. */
function baseName(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() ?? p;
}

/** Length of a file's stem (name minus extension) so Rename pre-selects just
 *  the part the user usually wants to change. Folders select the whole name. */
function stemLength(f: FileNode): number {
  if (f.kind === "folder") return f.name.length;
  const dot = f.name.lastIndexOf(".");
  return dot > 0 ? dot : f.name.length;
}

/** "foo.txt" → "foo copy.txt"; "bar" → "bar copy". */
function duplicateName(name: string, isDir: boolean): string {
  if (!isDir) {
    const dot = name.lastIndexOf(".");
    if (dot > 0) return `${name.slice(0, dot)} copy${name.slice(dot)}`;
  }
  return `${name} copy`;
}

// ----- Transfer queuing + conflict handling -----

/** A candidate transfer plus whether its target already exists, fed to the
 *  conflict pre-flight. */
type Candidate = { job: NewTransferJob; isDir: boolean; exists: boolean };

/** Enqueue jobs (if any) and surface a short confirmation. */
function queue(jobs: NewTransferJob[]) {
  if (jobs.length === 0) return;
  enqueueTransfers(jobs);
  toast.success(`Queued ${jobs.length} transfer${jobs.length > 1 ? "s" : ""}`);
}

/** Best-effort remote existence probe; a probe failure means "don't block". */
async function existsRemote(connectionId: string, path: string, isDir: boolean): Promise<boolean> {
  try {
    return await api.remoteExists(connectionId, path, isDir);
  } catch {
    return false;
  }
}

async function existsLocal(path: string): Promise<boolean> {
  try {
    return await api.fsExists(path);
  } catch {
    return false;
  }
}

/** Rebuild a job for "keep both" — rename the target's last segment so the
 *  existing item is left untouched. */
function keepBothJob(job: NewTransferJob, isDir: boolean): NewTransferJob {
  const newName = keepBothName(job.name, isDir);
  const idx = Math.max(job.dest.lastIndexOf("/"), job.dest.lastIndexOf("\\"));
  const newDest = idx >= 0 ? `${job.dest.slice(0, idx + 1)}${newName}` : newName;
  return { ...job, dest: newDest, name: newName };
}

/** "foo.txt" → "foo 2.txt"; "bar" → "bar 2". */
function keepBothName(name: string, isDir: boolean): string {
  if (!isDir) {
    const dot = name.lastIndexOf(".");
    if (dot > 0) return `${name.slice(0, dot)} 2${name.slice(dot)}`;
  }
  return `${name} 2`;
}

// ----- Path helpers (local) -----

function splitLocalPath(p: string): string[] {
  if (!p) return [];
  if (p === "/") return ["/"];
  const isWin = /^[A-Za-z]:[\\/]/.test(p);
  if (isWin) return p.split(/[\\/]+/).filter(Boolean);
  const parts = p.split("/").filter(Boolean);
  return ["/", ...parts];
}

function joinLocalPath(parts: string[]): string {
  if (parts.length === 0) return "/";
  if (parts[0] === "/") return "/" + parts.slice(1).join("/");
  if (/^[A-Za-z]:$/.test(parts[0])) return parts[0] + "\\" + parts.slice(1).join("\\");
  return parts.join("/");
}

// ----- Path helpers (remote) -----

function initialRemotePath(c: Connection): string {
  if (c.caps?.virtualBuckets) {
    if (c.bucket && c.defaultPath) {
      return `${c.bucket}/${c.defaultPath.replace(/^\/+/, "")}`;
    }
    if (c.bucket) return c.bucket;
    return "";
  }
  return c.defaultPath || "";
}

function splitRemotePath(c: Connection | null, path: string): string[] {
  if (!c) return [];
  if (c.caps?.virtualBuckets) {
    if (!path) return ["(buckets)"];
    return path.split("/").filter(Boolean);
  }
  // SFTP/FTP
  if (!path || path === "/") return ["/"];
  return ["/", ...path.split("/").filter(Boolean)];
}

function remoteFromSegments(c: Connection | null, segs: string[]): string {
  if (!c) return "";
  if (c.caps?.virtualBuckets) {
    if (segs.length === 0 || segs[0] === "(buckets)") return "";
    return segs.join("/");
  }
  if (segs.length === 0) return "";
  if (segs[0] === "/") return "/" + segs.slice(1).join("/");
  return "/" + segs.join("/");
}

function joinRemoteSegment(c: Connection | null, base: string, name: string): string {
  if (!c) return name;
  if (c.caps?.virtualBuckets) {
    return base ? `${base.replace(/\/$/, "")}/${name}` : name;
  }
  if (!base || base === "/") return `/${name}`;
  return `${base.replace(/\/+$/, "")}/${name}`;
}

function displayRemoteFull(c: Connection, path: string): string {
  if (isS3Family(c.kind)) return path ? `s3://${path}` : "s3://";
  const proto = c.kind === "sftp" ? "sftp" : c.kind === "ftp" ? "ftp" : "ftps";
  const host = c.host ?? "";
  const cleaned = path.startsWith("/") ? path : `/${path}`;
  return `${proto}://${host}${cleaned}`;
}

/** The Remote pane name's tooltip: the kind and address ("SFTP deploy@example.com"). */
function remoteTip(c: Connection): string {
  if (isS3Family(c.kind)) return [KIND_LABEL[c.kind], c.bucket || c.endpoint || c.region].filter(Boolean).join(" ");
  return `${KIND_LABEL[c.kind]} ${c.username ? `${c.username}@` : ""}${c.host ?? ""}`;
}

// ----- Mapping -----

function objectToFileNode(o: ObjectEntry): FileNode {
  const ext = o.name.includes(".") ? o.name.split(".").pop() : undefined;
  return {
    name: o.name,
    kind: o.kind,
    size: o.size ?? undefined,
    ext,
    modifiedAt: o.modified ? Date.parse(o.modified) : undefined,
  };
}

function localToFileNode(e: LocalEntry): FileNode {
  const ext = e.name.includes(".") ? e.name.split(".").pop() : undefined;
  return {
    name: e.name,
    kind: e.kind,
    size: e.size ?? undefined,
    ext,
    modifiedAt: e.modified ? Date.parse(e.modified) : undefined,
  };
}
