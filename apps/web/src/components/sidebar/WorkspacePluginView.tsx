import {
  WorkspacePlugin,
  loadPlugin,
  usePluginHost,
  validPluginItem,
  validPluginClip,
  type PluginVideo,
  type PluginField,
  type PluginButton,
  type PluginLink,
  type PluginBrowser,
  type PluginCopy,
  type PluginPage,
  pluginDocument,
  receivePluginMessage,
  type PluginFactory,
} from "@t3tools/client-runtime/workspace-plugin-react";
import { useAtomValue } from "@effect/atom-react";
import { projectPlugins } from "@t3tools/client-runtime/workspace-plugins";
import {
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthPreviewOperateScope,
  AuthSettingsWriteScope,
  type InstalledWorkspacePlugin,
  type ProjectId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { resolveReachableExternalServerUrl } from "~/browser/browserTargetResolver";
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

function Preview({
  threadRef,
  node,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly node: PluginVideo;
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

function Video(node: PluginVideo) {
  const { threadRef } = usePluginHost();
  const canRead = useEnvironmentScope(threadRef.environmentId, AuthFilesystemReadScope);
  if (!canRead || !validPluginClip({ ...node, threadId: threadRef.threadId })) return null;
  return (
    <Preview
      key={JSON.stringify([node.path, node.start, node.end])}
      threadRef={threadRef}
      node={node}
    />
  );
}

function File({ path, label }: PluginLink) {
  const { threadRef, onOpen } = usePluginHost();
  const canRead = useEnvironmentScope(threadRef.environmentId, AuthFilesystemReadScope);
  return (
    <Button
      variant="outline"
      title={path}
      disabled={!canRead || !validPluginItem({ type: "file", path })}
      onClick={() => {
        if (!readEnvironmentScope(threadRef.environmentId, AuthFilesystemReadScope)) return;
        useRightPanelStore.getState().openFile(threadRef, path);
        onOpen?.();
      }}
    >
      {label ?? path}
    </Button>
  );
}
function Browser({ url, label }: PluginBrowser) {
  const gt = useGT();
  const { threadRef, onOpen } = usePluginHost();
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const allowed = useEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope);
  const available = usePreviewAvailable(threadRef.environmentId);
  const [error, setError] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        title={url}
        disabled={!available || !allowed || !validPluginItem({ type: "browser", url })}
        onClick={async () => {
          if (!readEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope)) return;
          const result = await openUrlInPreview({ threadRef, openPreview, url });
          setError(result._tag === "Failure");
          if (result._tag === "Success") onOpen?.();
        }}
      >
        {label ?? url}
      </Button>
      {error && <span role="alert">{gt`Unable to open browser`}</span>}
    </>
  );
}

function PluginWebView(props: PluginPage) {
  const { threadRef } = usePluginHost();
  const { environmentId } = threadRef;
  const allowed = useEnvironmentScope(environmentId, AuthPreviewOperateScope);
  if ("html" in props) return <InlineDocument key={props.html} {...props} />;
  if (!allowed || !validPluginItem({ type: "browser", url: props.url })) return null;
  let src: string;
  try {
    src = resolveReachableExternalServerUrl(environmentId, props.url);
  } catch {
    return <Browser label={props.title} url={props.url} />;
  }
  return (
    <iframe
      title={props.title}
      src={src}
      sandbox="allow-scripts allow-forms"
      referrerPolicy="no-referrer"
      className="block w-full border-0"
      height={props.height ?? 320}
    />
  );
}

function InlineDocument({
  title,
  html,
  height,
  data,
  onMessage,
}: Extract<PluginPage, { html: string }>) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [port, setPort] = useState<MessagePort | null>(null);
  const json = JSON.stringify(data ?? null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Bind exactly once to the original sandboxed document, not later navigations.
  useLayoutEffect(() => {
    let channel: MessagePort | undefined;
    const connect = (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.data !== "t3-webview" ||
        !event.ports[0]
      )
        return;
      window.removeEventListener("message", connect);
      channel = event.ports[0];
      setPort(channel);
    };
    window.addEventListener("message", connect);
    return () => {
      window.removeEventListener("message", connect);
      channel?.close();
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keep the document's channel connected to the current plugin handler.
  useEffect(() => {
    if (!port) return;
    const handle = (event: MessageEvent) => receivePluginMessage(event.data, onMessage);
    port.addEventListener("message", handle);
    port.start();
    return () => port.removeEventListener("message", handle);
  }, [port, onMessage]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Update the frame without recreating its DOM or editor state.
  useEffect(() => {
    port?.postMessage(json);
  }, [port, json]);
  return (
    <iframe
      ref={frame}
      title={title}
      sandbox="allow-scripts"
      srcDoc={pluginDocument(html)}
      className="block w-full border-0"
      height={height ?? 320}
    />
  );
}

function Field({ label, value, onSubmit }: PluginField) {
  return (
    <form
      className="flex min-w-0 items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(String(new FormData(event.currentTarget).get("value") ?? ""));
      }}
    >
      <label className="min-w-0 flex-1 space-y-1 text-xs text-muted-foreground">
        {label}
        <Input name="value" key={value} defaultValue={value} />
      </label>
      <Button type="submit" variant="outline">
        <T>Apply</T>
      </Button>
    </form>
  );
}
function Action({ primary, onPress, label, disabled }: PluginButton) {
  return (
    <Button
      variant={primary ? "default" : "outline"}
      size="sm"
      disabled={disabled}
      onClick={onPress}
    >
      {label}
    </Button>
  );
}
function Copy({ value, label }: PluginCopy) {
  return (
    <Button variant="outline" onClick={() => void writeTextToClipboard(value)}>
      {label}
    </Button>
  );
}

async function load(code: string) {
  const [native, dom, client] = await Promise.all([
    import("react-native-web"),
    import("react-dom"),
    import("react-dom/client"),
  ]);
  // Electron permits inline scripts but disables eval. Keep the factory on this
  // temporary script and use the app's React instance for all package imports.
  const script: HTMLScriptElement & { factory?: PluginFactory } = document.createElement("script");
  script.textContent =
    "document.currentScript.factory = function(require,module,exports){\n" + code + "\n};";
  document.head.append(script);
  script.remove();
  if (!script.factory) throw Error("This page blocks plugin scripts");
  return loadPlugin(script.factory, {
    "react-native": native,
    "react-dom": dom,
    "react-dom/client": client,
    "@t3/plugin": { Button: Action, Field, File, Browser, WebView: PluginWebView, Copy, Video },
  });
}

export function WorkspacePluginView(props: {
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId;
  readonly plugin: InstalledWorkspacePlugin;
  readonly onOpen?: () => void;
}) {
  const compile = useAtomCommand(serverEnvironment.workspaceBundle, { reportFailure: false });
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const allowed = useEnvironmentScope(props.threadRef.environmentId, AuthSettingsWriteScope);
  if (!allowed) return <T>Plugin unavailable</T>;
  return (
    <WorkspacePlugin
      {...props}
      compile={compile}
      save={save}
      platform="desktop"
      load={load}
      renderReview={({ source, busy, error, run }) => (
        <div className="my-2 space-y-2 rounded-xl border border-border p-3 text-xs wrap-anywhere">
          <strong>{props.plugin.name}</strong>
          <p className="text-muted-foreground">
            <T>
              Only run code you trust. This plugin and its packages can access this app and your
              connected environments.
            </T>
          </p>
          <details>
            <summary className="cursor-pointer">
              <T>Review source</T>
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap">{source}</pre>
          </details>
          {error && (
            <p role="alert" className="text-destructive-foreground">
              {error}
            </p>
          )}
          <Button size="sm" variant="outline" onClick={run} disabled={busy}>
            {busy ? <T>Loading…</T> : <T>Run trusted code</T>}
          </Button>
        </div>
      )}
    />
  );
}
