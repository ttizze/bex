import { useNavigation } from "@react-navigation/native";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  exampleWorkspacePlugin,
  projectPlugins,
  workspaceBrowserUrl,
  workspaceInstallation,
  workspaceItemLabel,
  workspaceItemTarget,
  workspacePluginDetail,
  workspacePluginSource,
} from "@t3tools/client-runtime/workspace-plugins";
import {
  AuthFilesystemReadScope,
  AuthPreviewOperateScope,
  AuthSettingsWriteScope,
  type EnvironmentId,
  type ServerConfig,
  type WorkspaceItem,
  type WorkspacePluginChange,
} from "@t3tools/contracts";
import { useGT } from "gt-react-native";

import type { AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";
import * as Dialog from "../../components/ui/Dialog";
import { uuidv4 } from "../../lib/uuid";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOpenLocalPreview } from "../browser/useOpenLocalPreview";
import { fileRoutePathSegments } from "../files/filePath";

export function useWorkspacePluginMenu({
  environmentId,
  thread,
  config,
  canOpenFiles,
  onOpenPlugin,
  onInstall,
}: {
  readonly environmentId: EnvironmentId;
  readonly thread: EnvironmentThreadShell | undefined;
  readonly config: ServerConfig | null | undefined;
  readonly canOpenFiles: boolean;
  readonly onOpenPlugin: (id: string) => void;
  readonly onInstall: (source: string) => void;
}): AppBarMenu | null {
  const gt = useGT();
  const navigation = useNavigation();
  const openPreview = useOpenLocalPreview();
  const canEdit = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canPreview = useEnvironmentScope(environmentId, AuthPreviewOperateScope);
  const update = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  if (!thread || !config?.environment.capabilities.workspacePlugins) return null;
  const { projectId, id: threadId } = thread;
  const source = { environmentId, threadId };
  const plugins = projectPlugins(config.settings, projectId);
  const title = gt`Workspace`;
  const save = async (workspacePlugin: WorkspacePluginChange) => {
    if (!readEnvironmentScope(environmentId, AuthSettingsWriteScope)) return;
    const result = await update({ environmentId, input: { patch: { workspacePlugin } } });
    if (result._tag === "Failure") Dialog.alert(title, gt`Could not save workspace changes.`);
  };
  const open = (item: WorkspaceItem) => {
    if (item.type === "file") {
      if (canOpenFiles && readEnvironmentScope(environmentId, AuthFilesystemReadScope)) {
        navigation.navigate("ThreadFile", { ...source, path: fileRoutePathSegments(item.path) });
      }
    } else if (readEnvironmentScope(environmentId, AuthPreviewOperateScope)) {
      openPreview(source, item.url);
    }
  };
  const items: AppBarMenuItem[] = [];
  const invalidUrl = gt`Enter an http or https URL.`;
  if (canPreview) {
    const openUrl = gt`Open URL`;
    items.push({
      id: "open",
      title: openUrl,
      icon: "globe",
      onPress: () =>
        Dialog.prompt({
          title: openUrl,
          message: gt`Use localhost for a server running on your computer.`,
          initialValue: "",
          placeholder: exampleWorkspacePlugin.sidebar[1].url,
          confirmText: gt`Open`,
          onConfirm: (value) => {
            const url = workspaceBrowserUrl(value);
            if (url) open({ type: "browser", url });
            else Dialog.alert(openUrl, invalidUrl);
          },
        }),
    });
  }
  for (const plugin of plugins) {
    if (!plugin.enabled) continue;
    if (plugin.program)
      items.push({
        id: "app:" + plugin.id,
        title: plugin.name,
        icon: "puzzlepiece.extension",
        onPress: () => onOpenPlugin(plugin.id),
      });
    if (!plugin.sidebar.length) continue;
    const entries = plugin.sidebar.map((item) => ({
      id: `pin:${plugin.id}:${workspaceItemTarget(item)}`,
      title: workspaceItemLabel(item),
      subtitle: workspaceItemTarget(item),
      icon: item.type === "file" ? "doc" : "globe",
      disabled: item.type === "file" ? !canOpenFiles : !canPreview,
      onPress: () => open(item),
    }));
    if (entries.length === 1) items.push(...entries);
    else items.push({ id: `group:${plugin.id}`, title: plugin.name, items: entries });
  }
  if (canEdit) {
    const add = (type: "browser" | "file", name: string, icon: string) => {
      items.push({
        id: type,
        title: name,
        icon,
        onPress: () =>
          Dialog.prompt({
            title: name,
            initialValue: "",
            message:
              type === "file"
                ? gt`Enter a path relative to this project.`
                : gt`Pins are shared across paired devices.`,
            placeholder:
              type === "file"
                ? exampleWorkspacePlugin.sidebar[0].path
                : exampleWorkspacePlugin.sidebar[1].url,
            confirmText: gt`Pin`,
            onConfirm: (value) => {
              const change = workspaceInstallation(projectId, type, value, plugins, uuidv4);
              if (change) void save(change);
              else
                Dialog.alert(
                  name,
                  type === "file" ? gt`Enter a path relative to this project.` : invalidUrl,
                );
            },
          }),
      });
    };
    if (canOpenFiles) add("file", gt`Pin file`, "pin");
    if (canPreview) add("browser", gt`Pin URL`, "link");
    items.push({
      id: "install",
      title: gt`Install plugin`,
      icon: "puzzlepiece.extension",
      onPress: () => onInstall(""),
    });
    if (plugins.length)
      items.push({
        id: "manage",
        title: gt`Manage plugins`,
        icon: "gearshape",
        items: plugins.map((plugin) => ({
          id: `manage:${plugin.id}`,
          title: plugin.name,
          selected: plugin.enabled,
          subtitle: workspacePluginDetail(plugin),
          onPress: () =>
            Dialog.choose(plugin.name, [
              { text: gt`Edit`, onPress: () => onInstall(workspacePluginSource(plugin)) },
              {
                text: plugin.enabled ? gt`Disable` : gt`Enable`,
                onPress: () => void save({ projectId, id: plugin.id, enabled: !plugin.enabled }),
              },
              {
                text: gt`Remove`,
                style: "destructive",
                onPress: () => void save({ projectId, remove: plugin.id }),
              },
            ]),
        })),
      });
  }
  return items.length ? { title, icon: "globe", separateBackground: false, items } : null;
}
