import * as Schema from "effect/Schema";
import { NonNegativeInt, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const PluginId = TrimmedNonEmptyString.check(
  Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/),
);
const Label = TrimmedNonEmptyString.check(Schema.isMaxLength(120));
const Target = TrimmedNonEmptyString.check(
  Schema.isMaxLength(2048),
  Schema.makeFilter((text) => !/\p{Cc}/u.test(text)),
);

const RelativeFile = Target.check(
  Schema.makeFilter(
    (path) =>
      !path.includes("\\") &&
      !path.includes(":") &&
      !path.startsWith("~") &&
      path.split("/").every((part) => part !== "" && part !== "." && part !== ".."),
  ),
);
const BrowserUrl = Target.check(
  Schema.makeFilter((value) => {
    if (!/^https?:\/\//i.test(value)) return false;
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  }),
);
export const WorkspaceItem = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("file"),
    path: RelativeFile,
    label: Schema.optionalKey(Label),
  }),
  Schema.Struct({
    type: Schema.Literal("browser"),
    url: BrowserUrl,
    label: Schema.optionalKey(Label),
  }),
]);
export type WorkspaceItem = typeof WorkspaceItem.Type;

export const WorkspaceStateJson = Schema.String.check(
  Schema.isMaxLength(16_384),
  Schema.makeFilter((text) => {
    try {
      const state: unknown = JSON.parse(text);
      return state !== null && typeof state === "object" && !Array.isArray(state);
    } catch {
      return false;
    }
  }),
);
const VideoPath = RelativeFile.check(Schema.isPattern(/\.(mp4|mov|m4v)$/i));
const Time = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 43200 }));
export const WorkspaceClip = Schema.Struct({
  threadId: ThreadId,
  path: VideoPath,
  start: Time,
  end: Time,
}).check(Schema.makeFilter(({ start, end }) => end > start));
export type WorkspaceClip = typeof WorkspaceClip.Type;
const Program = Schema.Struct({
  source: TrimmedNonEmptyString.check(Schema.isMaxLength(65_536)),
  placement: Schema.Literals(["sidebar", "panel"]),
});
const PluginFields = {
  apiVersion: Schema.Literal(1),
  id: PluginId,
  name: Label,
  layout: Schema.optionalKey(Schema.Literals(["list", "grid"])),
  program: Schema.optionalKey(Program),
  sidebar: Schema.Array(WorkspaceItem).check(
    Schema.isMaxLength(40),
    Schema.makeFilter(
      (items) =>
        new Set(items.map((item) => (item.type === "file" ? item.path : item.url))).size ===
        items.length,
    ),
  ),
};
function hasContent(plugin: {
  readonly program?: unknown;
  readonly sidebar: readonly WorkspaceItem[];
}) {
  return plugin.program !== undefined || plugin.sidebar.length > 0;
}
export const WorkspacePlugin = Schema.Struct(PluginFields).check(Schema.makeFilter(hasContent));
export type WorkspacePlugin = typeof WorkspacePlugin.Type;

export const InstalledWorkspacePlugin = Schema.Struct({
  ...PluginFields,
  enabled: Schema.Boolean,
  revision: Schema.optionalKey(NonNegativeInt),
  data: Schema.optionalKey(WorkspaceStateJson),
}).check(Schema.makeFilter(hasContent));
export type InstalledWorkspacePlugin = typeof InstalledWorkspacePlugin.Type;

// Change one installation, so edits on a phone cannot overwrite other plugins on the desktop.
export const WorkspacePluginChange = Schema.Union([
  Schema.Struct({ projectId: ProjectId, install: WorkspacePlugin }),
  Schema.Struct({ projectId: ProjectId, id: PluginId, enabled: Schema.Boolean }),
  Schema.Struct({ projectId: ProjectId, remove: PluginId }),
  Schema.Struct({
    projectId: ProjectId,
    id: PluginId,
    revision: NonNegativeInt,
    data: WorkspaceStateJson,
  }),
]);
export type WorkspacePluginChange = typeof WorkspacePluginChange.Type;

export const WorkspaceViewInput = Schema.Struct({
  projectId: ProjectId,
  id: PluginId,
  platform: Schema.Literals(["desktop", "mobile"]),
  revision: NonNegativeInt,
});
export type WorkspaceViewInput = typeof WorkspaceViewInput.Type;
export const WorkspaceEvent = Schema.Struct({
  ...WorkspaceViewInput.fields,
  action: NonNegativeInt,
  value: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(4096))),
});
export type WorkspaceEvent = typeof WorkspaceEvent.Type;

const Inline = Schema.String.check(Schema.isMaxLength(4096));
const Color = Schema.String.check(Schema.isPattern(/^#[\da-f]{6}$/i));
const Spacing = Schema.optionalKey(NonNegativeInt.check(Schema.isLessThanOrEqualTo(64)));
const LayoutStyle = Schema.Struct({
  gap: Spacing,
  padding: Spacing,
  borderRadius: Spacing,
  backgroundColor: Schema.optionalKey(Color),
  alignItems: Schema.optionalKey(Schema.Literals(["flex-start", "center", "flex-end", "stretch"])),
  justifyContent: Schema.optionalKey(
    Schema.Literals(["flex-start", "center", "flex-end", "space-between"]),
  ),
});
const TextStyle = Schema.Struct({
  color: Schema.optionalKey(Color),
  fontSize: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 10, maximum: 48 }))),
  textAlign: Schema.optionalKey(Schema.Literals(["left", "center", "right"])),
});
const Leaf = Schema.Union([
  Schema.Struct({
    tag: Schema.Literals(["title", "text", "caption"]),
    label: Inline,
    style: Schema.optionalKey(TextStyle),
  }),
  Schema.Struct({
    tag: Schema.Literal("button"),
    label: Label,
    action: NonNegativeInt,
    primary: Schema.Boolean,
    disabled: Schema.Boolean,
  }),
  Schema.Struct({
    tag: Schema.Literal("field"),
    label: Label,
    action: NonNegativeInt,
    value: Inline,
  }),
  Schema.Struct({ tag: Schema.Literal("file"), path: RelativeFile, label: Label }),
  Schema.Struct({ tag: Schema.Literal("browser"), url: BrowserUrl, label: Label }),
  Schema.Struct({
    tag: Schema.Literal("video"),
    path: VideoPath,
    start: Time,
    end: Time,
  }),
  Schema.Struct({
    tag: Schema.Literal("copy"),
    label: Label,
    value: Schema.String.check(Schema.isMaxLength(16_384)),
  }),
]);
export type WorkspaceNode =
  | typeof Leaf.Type
  | {
      readonly tag: "stack" | "row" | "card";
      readonly style?: typeof LayoutStyle.Type;
      readonly children: readonly WorkspaceNode[];
    };
export const WorkspaceNode: Schema.Codec<WorkspaceNode> = Schema.Union([
  Leaf,
  Schema.Struct({
    tag: Schema.Literals(["stack", "row", "card"]),
    style: Schema.optionalKey(LayoutStyle),
    children: Schema.Array(Schema.suspend((): Schema.Codec<WorkspaceNode> => WorkspaceNode)).check(
      Schema.isMaxLength(256),
    ),
  }),
]);
export const WorkspaceView = Schema.Union([
  Schema.Struct({ root: WorkspaceNode }),
  Schema.Struct({ error: Schema.String }),
]);
export type WorkspaceView = typeof WorkspaceView.Type;
