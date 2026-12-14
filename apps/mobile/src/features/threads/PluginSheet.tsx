import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import {
  studioExample,
  workspaceInstallation,
  workspaceViewInput,
} from "@t3tools/client-runtime/workspace-plugins";
import {
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthPreviewOperateScope,
  AuthSettingsWriteScope,
  type EnvironmentId,
  type InstalledWorkspacePlugin,
  type ProjectId,
  type ScopedThreadRef,
  type WorkspaceNode,
} from "@t3tools/contracts";
import { useVideoPlayer, VideoView } from "expo-video";
import { useGT } from "gt-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";

import { AppText, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { Sheet } from "../../components/ui/Sheet";
import { SheetScrollView } from "../../components/ui/SheetScrollView";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { uuidv4 } from "../../lib/uuid";
import { useAssetUrl } from "../../state/assets";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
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
  const { environmentId } = threadRef;
  const input = workspaceViewInput(projectId, plugin, "mobile");
  const query = serverEnvironment.workspacePluginView({ environmentId, input });
  const view = useAtomValue(query);
  const retry = useAtomRefresh(query);
  const event = useAtomCommand(serverEnvironment.workspacePluginEvent, { reportFailure: false });
  const navigation = useNavigation();
  const preview = useOpenLocalPreview();
  const canAct = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canRead = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const canBrowse = useEnvironmentScope(environmentId, AuthPreviewOperateScope);
  const [busy, setBusy] = useState(false);
  const dispatch = async (action: number, value?: string) => {
    if (busy || !canAct) return;
    setBusy(true);
    const result = await event({
      environmentId,
      input: { ...input, action, ...(value === undefined ? {} : { value }) },
    });
    setBusy(false);
    if (result._tag === "Failure") Dialog.alert(gt`Unable to update plugin`);
    else if ("error" in result.value) Dialog.alert(plugin.name, result.value.error);
  };
  const renderNode = (node: WorkspaceNode, key: string): ReactNode => {
    switch (node.tag) {
      case "row":
      case "card":
      case "stack":
        return (
          <View
            key={key}
            style={node.style}
            className={
              node.tag === "row"
                ? "flex-row flex-wrap items-center gap-2"
                : node.tag === "card"
                  ? "grow gap-2 rounded-xl bg-secondary p-3"
                  : "gap-3"
            }
          >
            {node.children.map((child, index) => renderNode(child, key + "." + index))}
          </View>
        );
      case "title":
      case "text":
      case "caption":
        return (
          <AppText
            key={key}
            style={node.style}
            className={
              node.tag === "title"
                ? "text-xl font-t3-bold"
                : node.tag === "caption"
                  ? "text-sm text-foreground-muted"
                  : "text-base"
            }
          >
            {node.label}
          </AppText>
        );
      case "field":
        return (
          <View key={key} className="gap-1">
            <AppText>{node.label}</AppText>
            <AppTextInput
              key={node.value}
              defaultValue={node.value}
              accessibilityLabel={node.label}
              maxLength={4096}
              autoCorrect={false}
              autoCapitalize="none"
              editable={canAct && !busy}
              returnKeyType="done"
              onSubmitEditing={(e) => void dispatch(node.action, e.nativeEvent.text)}
            />
          </View>
        );
      case "button":
        return (
          <Button
            key={key}
            label={node.label}
            tone={node.primary ? "primary" : "secondary"}
            size="compact"
            disabled={busy || !canAct || node.disabled}
            onPress={() => void dispatch(node.action)}
          />
        );
      case "file":
        return (
          <Button
            key={key}
            icon="doc"
            label={node.label}
            disabled={!canRead}
            onPress={() => {
              if (!readEnvironmentScope(environmentId, AuthFilesystemReadScope)) return;
              onClose();
              navigation.navigate("ThreadFile", {
                ...threadRef,
                path: fileRoutePathSegments(node.path),
              });
            }}
          />
        );
      case "browser":
        return (
          <Button
            key={key}
            icon="globe"
            label={node.label}
            disabled={!canBrowse}
            onPress={() => {
              if (!readEnvironmentScope(environmentId, AuthPreviewOperateScope)) return;
              onClose();
              preview(threadRef, node.url);
            }}
          />
        );
      case "copy":
        return (
          <Button
            key={key}
            label={node.label}
            size="compact"
            onPress={() => copyTextWithHaptic(node.value)}
          />
        );
      case "video":
        return canRead ? <Preview key={key} threadRef={threadRef} node={node} /> : null;
    }
  };
  const display =
    view._tag === "Initial"
      ? null
      : view._tag === "Failure"
        ? { error: gt`Plugin unavailable` }
        : view.value;
  return (
    <Sheet expanded title={plugin.name} onClose={onClose}>
      <SheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 18, gap: 12 }}
      >
        {display === null ? (
          <AppText>{gt`Loading…`}</AppText>
        ) : "error" in display ? (
          <>
            <AppText>{display.error}</AppText>
            <Button label={gt`Retry`} onPress={retry} />
          </>
        ) : (
          renderNode(display.root, "root")
        )}
      </SheetScrollView>
    </Sheet>
  );
}
