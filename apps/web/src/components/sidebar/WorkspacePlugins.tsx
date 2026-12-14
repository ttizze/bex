import { WorkspacePluginView } from "./WorkspacePluginView";
import { useAtomValue } from "@effect/atom-react";
import {
  exampleWorkspacePlugin,
  studioExample,
  projectPlugins,
  workspaceBrowserUrl,
  workspaceInstallation,
  workspaceItemLabel,
  workspaceItemTarget,
  workspacePluginDetail,
  workspacePluginSource,
  type WorkspaceInput,
} from "@t3tools/client-runtime/workspace-plugins";
import {
  AuthFilesystemReadScope,
  AuthPreviewOperateScope,
  AuthSettingsWriteScope,
  type ScopedThreadRef,
  type WorkspaceItem,
  type WorkspacePluginChange,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FileIcon,
  GlobeIcon,
  PinIcon,
  PencilIcon,
  PuzzleIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";

import { usePreviewAvailable } from "~/browser/previewRuntime";
import { cn, randomUUID } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import { useQuietThreadShell } from "~/state/entities";
import { previewEnvironment } from "~/state/preview";
import { serverEnvironment } from "~/state/server";
import { readEnvironmentScope, useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { openUrlInPreview } from "~/browser/openFileInPreview";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogPanel,
  DialogFooter,
  DialogDescription,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";

export function WorkspacePlugins({
  threadRef,
  onOpen,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const { environmentId } = threadRef;
  const projectId = useQuietThreadShell(threadRef)?.projectId;
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const canEdit = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canRead = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const canPreview = useEnvironmentScope(environmentId, AuthPreviewOperateScope);
  const browser = usePreviewAvailable(environmentId) && canPreview;
  const update = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const [expanded, setExpanded] = useState(true);
  const [mode, setMode] = useState<WorkspaceInput | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!projectId || !config?.environment.capabilities.workspacePlugins) return null;
  const plugins = projectPlugins(config.settings, projectId);
  const active = plugins.filter((plugin) => plugin.enabled);
  if (!canEdit && !browser && !active.length) return null;
  const show = (kind: WorkspaceInput | null) => {
    setInput("");
    setError("");
    setMode(kind);
  };
  const save = async (workspacePlugin: WorkspacePluginChange, close = false) => {
    if (busy || !readEnvironmentScope(environmentId, AuthSettingsWriteScope)) return;
    setError("");
    setBusy(true);
    const result = await update({ environmentId, input: { patch: { workspacePlugin } } });
    setBusy(false);
    if (result._tag === "Failure") setError(gt`Could not save workspace changes.`);
    else if (close) {
      setExpanded(true);
      show(null);
    }
  };
  const open = async (item: WorkspaceItem) => {
    if (busy) return;
    if (item.type === "file") {
      if (!readEnvironmentScope(environmentId, AuthFilesystemReadScope)) return;
      useRightPanelStore.getState().openFile(threadRef, item.path);
    } else {
      if (!browser || !readEnvironmentScope(environmentId, AuthPreviewOperateScope)) return;
      setBusy(true);
      const result = await openUrlInPreview({ threadRef, openPreview, url: item.url });
      setBusy(false);
      if (result._tag === "Failure") {
        const title = gt`Unable to open browser`;
        if (mode) setError(title);
        else toastManager.add({ type: "error", title });
        return;
      }
    }
    show(null);
    onOpen();
  };
  const invalidUrl = gt`Enter an http or https URL.`;
  const submit = (pin: boolean) => {
    if (!mode || busy) return;
    if (mode === "browser" && !pin) {
      const url = workspaceBrowserUrl(input);
      if (!url) return setError(invalidUrl);
      return void open({ type: "browser", url });
    }
    const change = workspaceInstallation(projectId, mode, input, plugins, randomUUID);
    if (change) return void save(change, true);
    setError(
      mode === "file"
        ? gt`Enter a path relative to this project.`
        : mode === "browser"
          ? invalidUrl
          : gt`Invalid plugin. Check the version and sidebar entries.`,
    );
  };
  const titles = { file: gt`Pin file`, browser: gt`Open URL`, plugin: gt`Workspace plugins` };
  const example = mode === "plugin" ? JSON.stringify(exampleWorkspacePlugin, null, 2) : "";
  return (
    <section className="mb-2 px-1">
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost-muted"
          size="compact"
          aria-expanded={expanded}
          className="min-w-0 flex-1 justify-start"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />} <T>Workspace</T>
        </Button>
        {browser && (
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={titles.browser}
            title={titles.browser}
            onClick={() => show("browser")}
          >
            <GlobeIcon />
          </Button>
        )}
        {canEdit && canRead && (
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={titles.file}
            title={titles.file}
            onClick={() => show("file")}
          >
            <PinIcon />
          </Button>
        )}
        {canEdit && (
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={titles.plugin}
            title={titles.plugin}
            onClick={() => show("plugin")}
          >
            <PuzzleIcon />
          </Button>
        )}
      </div>
      {expanded &&
        active.map((plugin) => (
          <div key={plugin.id}>
            {plugin.program &&
              (plugin.program.placement === "sidebar" ? (
                <WorkspacePluginView
                  plugin={plugin}
                  threadRef={threadRef}
                  projectId={projectId}
                  onOpen={onOpen}
                />
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => {
                    useRightPanelStore.getState().openPlugin(threadRef, plugin.id);
                    onOpen();
                  }}
                >
                  <PuzzleIcon />
                  <span className="truncate">{plugin.name}</span>
                </Button>
              ))}
            {plugin.sidebar.length > 1 && (
              <div className="truncate px-2 pt-2 text-xs text-muted-foreground">{plugin.name}</div>
            )}
            <div
              className={cn(
                "grid gap-0.5",
                plugin.layout === "grid" && plugin.sidebar.length > 1
                  ? "grid-cols-2"
                  : "grid-cols-1",
              )}
            >
              {plugin.sidebar.map((item) => (
                <Button
                  key={workspaceItemTarget(item)}
                  variant="ghost"
                  size={plugin.layout === "grid" ? "compact" : "sm"}
                  className="min-w-0 justify-start"
                  title={workspaceItemTarget(item)}
                  disabled={busy || (item.type === "file" ? !canRead : !browser)}
                  onClick={() => void open(item)}
                >
                  {item.type === "file" ? <FileIcon /> : <GlobeIcon />}
                  <span className="truncate">{workspaceItemLabel(item)}</span>
                </Button>
              ))}
            </div>
          </div>
        ))}
      <Dialog
        open={mode !== null}
        onOpenChange={(next) => {
          if (!next && !busy) show(null);
        }}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{mode && titles[mode]}</DialogTitle>
            <DialogDescription>
              {mode === "file"
                ? gt`Enter a path relative to this project.`
                : mode === "browser"
                  ? gt`Open a page in the right panel or pin its URL for this project.`
                  : gt`Paste TSX or a JSON manifest. The same ID updates an existing plugin. Code and state are shared across paired devices.`}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            {mode === "plugin" ? (
              <>
                {plugins.map((plugin) => (
                  <div key={plugin.id} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{plugin.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {workspacePluginDetail(plugin)}
                      </div>
                    </div>
                    <Button
                      variant="ghost-muted"
                      size="icon-sm"
                      disabled={busy}
                      aria-label={gt`Edit ${{ name: plugin.name }}`}
                      onClick={() => {
                        setInput(workspacePluginSource(plugin));
                        setError("");
                      }}
                    >
                      <PencilIcon />
                    </Button>
                    <Switch
                      checked={plugin.enabled}
                      aria-label={plugin.name}
                      disabled={busy}
                      onCheckedChange={(enabled) =>
                        void save({ projectId, id: plugin.id, enabled })
                      }
                    />
                    <Button
                      variant="ghost-destructive"
                      size="icon-sm"
                      aria-label={gt`Remove ${{ name: plugin.name }}`}
                      disabled={busy}
                      onClick={() => void save({ projectId, remove: plugin.id })}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                ))}
                <Textarea
                  aria-label={gt`Plugin manifest`}
                  rows={8}
                  value={input}
                  placeholder={example}
                  onChange={(event) => setInput(event.target.value)}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="self-start"
                  disabled={busy}
                  onClick={() => setInput(example)}
                >
                  <T>Use example</T>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setInput(studioExample)}
                >
                  {" "}
                  <T>Try Clip Studio</T>
                </Button>
              </>
            ) : (
              <Input
                autoFocus
                aria-label={mode ? titles[mode] : undefined}
                value={input}
                placeholder={
                  mode === "file"
                    ? exampleWorkspacePlugin.sidebar[0].path
                    : exampleWorkspacePlugin.sidebar[1].url
                }
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) submit(false);
                }}
              />
            )}
            {error && (
              <p className="text-sm text-destructive-foreground" role="alert">
                {error}
              </p>
            )}
          </DialogPanel>
          <DialogFooter>
            {mode === "browser" && canEdit && (
              <Button
                variant="outline"
                disabled={busy || !input.trim()}
                onClick={() => submit(true)}
              >
                <T>Pin URL</T>
              </Button>
            )}
            <Button disabled={busy || !input.trim()} onClick={() => submit(false)}>
              {mode === "plugin" ? gt`Install or update` : mode === "file" ? titles.file : gt`Open`}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </section>
  );
}
