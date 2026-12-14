import { useAtomValue, useAtomRefresh } from "@effect/atom-react";
import { projectPlugins, workspaceViewInput } from "@t3tools/client-runtime/workspace-plugins";
import {
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthPreviewOperateScope,
  AuthSettingsWriteScope,
  type InstalledWorkspacePlugin,
  type ProjectId,
  type ScopedThreadRef,
  type WorkspaceNode,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState, type ReactNode } from "react";
import { useAssetUrlState } from "~/assets/assetUrls";
import { openUrlInPreview } from "~/browser/openFileInPreview";
import { usePreviewAvailable } from "~/browser/previewRuntime";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { useRightPanelStore } from "~/rightPanelStore";
import { useQuietThreadShell } from "~/state/entities";
import { previewEnvironment } from "~/state/preview";
import { serverEnvironment } from "~/state/server";
import { readEnvironmentScope, useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

export function WorkspacePluginPanel({
  threadRef,
  pluginId,
  visible,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly pluginId: string;
  readonly visible: boolean;
}) {
  const config = useAtomValue(serverEnvironment.configValueAtom(threadRef.environmentId));
  const projectId = useQuietThreadShell(threadRef)?.projectId;
  if (!visible || !projectId) return null;
  const plugin = projectPlugins(config?.settings, projectId).find(
    (p) => p.id === pluginId && p.enabled,
  );
  return (
    <div className="h-full overflow-auto p-4">
      {plugin?.program ? (
        <WorkspacePluginView threadRef={threadRef} projectId={projectId} plugin={plugin} />
      ) : (
        <T>Plugin unavailable</T>
      )}
    </div>
  );
}

function Clip({
  threadRef,
  node,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly node: Extract<WorkspaceNode, { tag: "video" }>;
}) {
  const gt = useGT();
  const { environmentId, threadId } = threadRef;
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const encode = useAtomCommand(serverEnvironment.workspaceExportClip, { reportFailure: false });
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const save = async () => {
    if (exporting || !readEnvironmentScope(environmentId, AuthFilesystemWriteScope)) return;
    setExporting(true);
    setNotice("");
    const { path, start, end } = node;
    const result = await encode({ environmentId, input: { threadId, path, start, end } });
    setExporting(false);
    if (result._tag === "Success" && "path" in result.value) {
      setNotice(gt`Saved ${{ path: result.value.path }}`);
    } else {
      setNotice(
        result._tag === "Success" && "error" in result.value && result.value.error === "ffmpeg"
          ? gt`Install FFmpeg on the host to export clips.`
          : gt`Export failed. Check the video and selected range.`,
      );
    }
  };
  const label = exporting ? gt`Exporting…` : gt`Export MP4`;
  const asset = useAssetUrlState(threadRef.environmentId, {
    _tag: "media-file",
    threadId: threadRef.threadId,
    path: node.path,
  });
  if (asset._tag !== "Success")
    return <div className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">{node.path}</div>;
  return (
    <div className="space-y-2">
      <video
        aria-label={node.path}
        className="aspect-video w-full rounded-lg bg-black"
        controls
        playsInline
        preload="metadata"
        src={asset.url}
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = node.start;
        }}
        onPlay={(e) => {
          const video = e.currentTarget;
          if (video.currentTime < node.start || (node.end > 0 && video.currentTime >= node.end))
            video.currentTime = node.start;
        }}
        onTimeUpdate={(e) => {
          const video = e.currentTarget;
          if (!video.paused && node.end > 0 && video.currentTime >= node.end) {
            video.pause();
            video.currentTime = node.end;
          }
        }}
      />
      {node.end > node.start && canWrite && (
        <Button disabled={exporting} variant="outline" onClick={() => void save()}>
          {label}
        </Button>
      )}
      {notice && (
        <p role="status" className="text-xs">
          {notice}
        </p>
      )}
    </div>
  );
}

export function WorkspacePluginView({
  threadRef,
  plugin,
  projectId,
  onOpen,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId;
  readonly plugin: InstalledWorkspacePlugin;
  readonly onOpen?: () => void;
}) {
  const gt = useGT();
  const { environmentId } = threadRef;
  const input = workspaceViewInput(projectId, plugin, "desktop");
  const query = serverEnvironment.workspacePluginView({ environmentId, input });
  const view = useAtomValue(query);
  const refresh = useAtomRefresh(query);
  const event = useAtomCommand(serverEnvironment.workspacePluginEvent, { reportFailure: false });
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const canEdit = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canRead = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const preview = useEnvironmentScope(environmentId, AuthPreviewOperateScope);
  const canPreview = usePreviewAvailable(environmentId) && preview;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dispatch = async (action: number, value?: string) => {
    if (busy || !canEdit) return;
    setBusy(true);
    setError("");
    const result = await event({
      environmentId,
      input: { ...input, action, ...(value === undefined ? {} : { value }) },
    });
    setBusy(false);
    if (result._tag === "Failure") setError(gt`Unable to update plugin`);
    else if ("error" in result.value) setError(result.value.error);
  };
  const renderNode = (node: WorkspaceNode, key: string): ReactNode => {
    switch (node.tag) {
      case "row":
      case "stack":
      case "card":
        return (
          <div
            key={key}
            style={node.style}
            className={
              node.tag === "row"
                ? "flex flex-wrap items-center gap-2"
                : node.tag === "card"
                  ? "flex min-w-0 flex-1 flex-col gap-2 rounded-xl border border-border bg-muted/40 p-3"
                  : "flex min-w-0 flex-col gap-3"
            }
          >
            {node.children.map((child, index) => renderNode(child, key + "." + index))}
          </div>
        );
      case "title":
        return (
          <h3 key={key} style={node.style} className="text-lg font-semibold">
            {node.label}
          </h3>
        );
      case "caption":
        return (
          <p key={key} style={node.style} className="text-xs text-muted-foreground">
            {node.label}
          </p>
        );
      case "text":
        return (
          <p key={key} style={node.style} className="whitespace-pre-wrap text-sm">
            {node.label}
          </p>
        );
      case "button":
        return (
          <Button
            key={key}
            size="sm"
            variant={node.primary ? "default" : "outline"}
            disabled={busy || node.disabled || !canEdit}
            onClick={() => void dispatch(node.action)}
          >
            {node.label}
          </Button>
        );
      case "field":
        return (
          <form
            key={key}
            className="flex min-w-0 items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void dispatch(node.action, String(new FormData(e.currentTarget).get("value") ?? ""));
            }}
          >
            <label className="min-w-0 flex-1 space-y-1 text-xs text-muted-foreground">
              {node.label}
              <Input
                name="value"
                key={node.value}
                maxLength={4096}
                defaultValue={node.value}
                disabled={!canEdit || busy}
              />
            </label>
            <Button type="submit" disabled={busy || !canEdit} variant="outline">
              <T>Apply</T>
            </Button>
          </form>
        );
      case "file":
        return (
          <Button
            key={key}
            variant="outline"
            disabled={!canRead}
            title={node.path}
            onClick={() => {
              if (!readEnvironmentScope(environmentId, AuthFilesystemReadScope)) return;
              useRightPanelStore.getState().openFile(threadRef, node.path);
              onOpen?.();
            }}
          >
            {node.label}
          </Button>
        );
      case "browser":
        return (
          <Button
            key={key}
            variant="outline"
            disabled={!canPreview || busy}
            title={node.url}
            onClick={async () => {
              if (!readEnvironmentScope(environmentId, AuthPreviewOperateScope)) return;
              setBusy(true);
              const result = await openUrlInPreview({ threadRef, openPreview, url: node.url });
              setBusy(false);
              if (result._tag === "Failure") setError(gt`Unable to open browser`);
              else onOpen?.();
            }}
          >
            {node.label}
          </Button>
        );
      case "copy":
        return (
          <Button key={key} variant="outline" onClick={() => void writeTextToClipboard(node.value)}>
            {node.label}
          </Button>
        );
      case "video":
        return canRead ? (
          <Clip key={key + node.path + node.start} node={node} threadRef={threadRef} />
        ) : null;
    }
  };
  if (view._tag === "Initial") return <T>Loading…</T>;
  const display = view._tag === "Failure" ? { error: gt`Plugin unavailable` } : view.value;
  if ("error" in display)
    return (
      <div className="space-y-2 text-sm">
        <p>{display.error}</p>
        <Button variant="outline" onClick={refresh}>
          <T>Retry</T>
        </Button>
      </div>
    );
  return (
    <div className="space-y-3 wrap-anywhere">
      {renderNode(display.root, "root")}
      {error && (
        <p role="alert" className="text-sm text-destructive-foreground">
          {error}
        </p>
      )}
    </div>
  );
}
