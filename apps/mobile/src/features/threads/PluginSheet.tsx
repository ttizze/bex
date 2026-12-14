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
import Native from "react-native";
import { useNavigation } from "@react-navigation/native";
import { studioExample, workspaceInstallation } from "@t3tools/client-runtime/workspace-plugins";
import {
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthPreviewOperateScope,
  AuthSettingsWriteScope,
  type EnvironmentId,
  type InstalledWorkspacePlugin,
  type ProjectId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { useVideoPlayer, VideoView } from "expo-video";
import { useGT } from "gt-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { WebView } from "react-native-webview";
import { View } from "react-native";

import { AppText, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { Sheet } from "../../components/ui/Sheet";
import { SheetScrollView } from "../../components/ui/SheetScrollView";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { uuidv4 } from "../../lib/uuid";
import { useAssetUrl } from "../../state/assets";
import { useEnvironmentPreviewTunnelOff } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { localPreviewUrlForDevice, loopbackUrlForDevice } from "../browser/browserTabs";
import { TunnelWebView } from "../browser/TunnelWebView";
import { useOpenLocalPreview } from "../browser/useOpenLocalPreview";
import { fileRoutePathSegments } from "../files/filePath";

export function InstallPluginSheet({
  environmentId,
  projectId,
  plugins,
  initial,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly initial: string;
  readonly plugins: readonly InstalledWorkspacePlugin[];
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const submit = async () => {
    if (saving || !readEnvironmentScope(environmentId, AuthSettingsWriteScope)) return;
    const workspacePlugin = workspaceInstallation(projectId, "plugin", text, plugins, uuidv4);
    if (!workspacePlugin)
      return Dialog.alert(gt`Invalid plugin. Check the version and sidebar entries.`);
    setSaving(true);
    const result = await save({ environmentId, input: { patch: { workspacePlugin } } });
    setSaving(false);
    if (result._tag === "Failure") Dialog.alert(gt`Could not save workspace changes.`);
    else onClose();
  };
  return (
    <Sheet title={gt`Install plugin`} onClose={onClose}>
      <SheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 18, gap: 12 }}
      >
        <AppText>{gt`Paste TSX or a JSON manifest. The same ID updates an existing plugin. Code and state are shared across paired devices.`}</AppText>
        <AppTextInput
          multiline
          smartInsertDelete={false}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ height: 145, textAlignVertical: "top" }}
          accessibilityLabel={gt`Plugin manifest`}
          value={text}
          onChangeText={setText}
        />
        <Button
          label={gt`Install or update`}
          disabled={!text.trim() || saving}
          tone="primary"
          onPress={() => void submit()}
        />
        <Button label={gt`Try Clip Studio`} onPress={() => setText(studioExample)} />
      </SheetScrollView>
    </Sheet>
  );
}

function Clip({
  url,
  start,
  end,
}: {
  readonly url: string;
  readonly start: number;
  readonly end: number;
}) {
  const player = useVideoPlayer(url, (p) => {
    p.timeUpdateEventInterval = 0.1;
    p.staysActiveInBackground = false;
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- synchronize the native player with the selected in and out points
  useEffect(() => {
    const seek = () => {
      player.seekBy(start - player.currentTime);
    };
    if (player.status === "readyToPlay") seek();
    const loading = player.addListener("sourceLoad", seek);
    const playing = player.addListener("playingChange", ({ isPlaying }) => {
      if (isPlaying && (player.currentTime < start || (end > 0 && player.currentTime >= end)))
        seek();
    });
    const time = player.addListener("timeUpdate", ({ currentTime }) => {
      if (player.playing && end > 0 && currentTime >= end) player.pause();
    });
    return () => {
      loading.remove();
      playing.remove();
      time.remove();
    };
  }, [player, start, end]);
  return (
    <VideoView player={player} style={{ width: "100%", aspectRatio: 16 / 9 }} nativeControls />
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
  const url = useAssetUrl(threadRef.environmentId, {
    _tag: "media-file",
    threadId: threadRef.threadId,
    path: node.path,
  });
  return url ? (
    <View className="gap-2">
      <Clip url={url} start={node.start} end={node.end} />
      {node.end > node.start && canWrite && (
        <Button disabled={exporting} label={label} onPress={() => void save()} />
      )}
      {notice && <AppText>{notice}</AppText>}
    </View>
  ) : (
    <AppText>{node.path}</AppText>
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
  const navigation = useNavigation();
  return (
    <Button
      icon="doc"
      label={label ?? path}
      disabled={!canRead || !validPluginItem({ type: "file", path })}
      onPress={() => {
        if (!readEnvironmentScope(threadRef.environmentId, AuthFilesystemReadScope)) return;
        onOpen?.();
        navigation.navigate("ThreadFile", { ...threadRef, path: fileRoutePathSegments(path) });
      }}
    />
  );
}
function Browser({ url, label }: PluginBrowser) {
  const { threadRef, onOpen } = usePluginHost();
  const preview = useOpenLocalPreview();
  const canBrowse = useEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope);
  return (
    <Button
      icon="globe"
      label={label ?? url}
      disabled={!canBrowse || !validPluginItem({ type: "browser", url })}
      onPress={() => {
        if (!readEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope)) return;
        onOpen?.();
        preview(threadRef, url);
      }}
    />
  );
}

function PluginWebView(props: PluginPage) {
  if ("html" in props) return <InlineDocument key={props.html} {...props} />;
  return <PluginPageView key={props.url} {...props} />;
}

function PluginPageView({ url, title, height }: Extract<PluginPage, { url: string }>) {
  const {
    threadRef: { environmentId },
  } = usePluginHost();
  const canBrowse = useEnvironmentScope(environmentId, AuthPreviewOperateScope);
  const tunnelOff = useEnvironmentPreviewTunnelOff(environmentId);
  const [failed, setFailed] = useState(false);
  if (!canBrowse || !validPluginItem({ type: "browser", url })) return null;
  const target = localPreviewUrlForDevice(url);
  if (!target || failed || (tunnelOff && loopbackUrlForDevice(url)))
    return <Browser label={title} url={url} />;
  return (
    <TunnelWebView
      accessibilityLabel={title}
      style={{ height: height ?? 320 }}
      environmentId={environmentId}
      url={target}
      onLoadError={() => setFailed(true)}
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
  const ref = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const source = useMemo(() => ({ html: pluginDocument(html) }), [html]);
  const json = JSON.stringify(data ?? null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Preserve the editor's selection and undo history across plugin updates.
  useEffect(() => {
    if (ready)
      ref.current?.injectJavaScript("window.t3.receive(" + JSON.stringify(json) + ");true;");
  }, [ready, json]);
  return (
    <View style={{ height: height ?? 320 }}>
      <WebView<object>
        ref={ref}
        accessibilityLabel={title}
        source={source}
        incognito
        originWhitelist={["*"]}
        nestedScrollEnabled
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={({ url }) => url === "about:blank"}
        onLoad={() => setReady(true)}
        onMessage={(event) => receivePluginMessage(event.nativeEvent.data, onMessage)}
      />
    </View>
  );
}

function Field({ label, value, onSubmit }: PluginField) {
  return (
    <View className="gap-1">
      <AppText>{label}</AppText>
      <AppTextInput
        key={value}
        defaultValue={String(value)}
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="done"
        onSubmitEditing={(e) => onSubmit(e.nativeEvent.text)}
      />
    </View>
  );
}
function Action({ label, onPress, primary, disabled }: PluginButton) {
  return (
    <Button
      label={label}
      tone={primary ? "primary" : "secondary"}
      disabled={!!disabled}
      onPress={onPress}
      size="compact"
    />
  );
}
function Copy({ label, value }: PluginCopy) {
  return <Button label={label} size="compact" onPress={() => copyTextWithHaptic(value)} />;
}
function load(code: string) {
  const factory = new Function("require", "module", "exports", code) as PluginFactory;
  return loadPlugin(factory, {
    "react-native": Native,
    "@t3/plugin": { Button: Action, Field, File, Browser, WebView: PluginWebView, Copy, Video },
  });
}
export function PluginSheet({
  threadRef,
  projectId,
  plugin,
  onClose,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId;
  readonly plugin: InstalledWorkspacePlugin;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const compile = useAtomCommand(serverEnvironment.workspaceBundle, { reportFailure: false });
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const allowed = useEnvironmentScope(threadRef.environmentId, AuthSettingsWriteScope);
  const [showSource, setShowSource] = useState(false);
  return (
    <Sheet expanded title={plugin.name} onClose={onClose}>
      <SheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 18, gap: 12 }}
      >
        {allowed ? (
          <WorkspacePlugin
            threadRef={threadRef}
            projectId={projectId}
            plugin={plugin}
            onOpen={onClose}
            compile={compile}
            save={save}
            platform="mobile"
            load={load}
            renderReview={({ source, busy, error, run }) => (
              <>
                <AppText>{gt`Only run code you trust. This plugin and its packages can access this app and your connected environments.`}</AppText>
                <Button label={gt`Review source`} onPress={() => setShowSource(!showSource)} />
                {showSource && (
                  <AppText selectable className="text-xs">
                    {source}
                  </AppText>
                )}
                {error ? <AppText>{error}</AppText> : null}
                <Button
                  disabled={busy}
                  tone="primary"
                  label={busy ? gt`Loading…` : gt`Run trusted code`}
                  onPress={run}
                />
              </>
            )}
          />
        ) : (
          <AppText>{gt`Plugin unavailable`}</AppText>
        )}
      </SheetScrollView>
    </Sheet>
  );
}
