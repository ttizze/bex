import {
  applyServerSettingsWirePatch,
  AuthSettingsWriteScope,
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  clientRpcRequiredScopes,
  WS_METHODS,
  ThreadId,
  WorkspaceClip,
  DEFAULT_SERVER_SETTINGS,
  diffServerSettingsWire,
  ProjectId,
  requiredScopesForServerSettingsPatch,
  ServerSettingsPatch,
} from "@t3tools/contracts";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import {
  exampleWorkspacePlugin,
  studioExample,
  workspacePluginSource,
  projectPlugins,
  workspaceBrowserUrl,
  workspaceInstallation,
} from "./workspacePlugins.ts";

const decodePatch = Schema.decodeUnknownSync(ServerSettingsPatch);
const project = ProjectId.make("p");
const add = (value: unknown) =>
  workspaceInstallation(project, "plugin", JSON.stringify(value), [], () => "pin");

it("round trips project pins through the settings wire, including the final removal", () => {
  const change = add(exampleWorkspacePlugin);
  const patch = decodePatch({ workspacePlugin: change });
  expect(requiredScopesForServerSettingsPatch(patch)).toEqual([AuthSettingsWriteScope]);
  const desktop = applyServerSettingsPatch(DEFAULT_SERVER_SETTINGS, patch);
  const phone = applyServerSettingsWirePatch(
    DEFAULT_SERVER_SETTINGS,
    diffServerSettingsWire(DEFAULT_SERVER_SETTINGS, desktop),
  );
  expect(projectPlugins(phone, project)).toEqual([{ ...exampleWorkspacePlugin, enabled: true }]);
  expect(projectPlugins(phone, ProjectId.make("other"))).toEqual([]);
  const removed = applyServerSettingsPatch(phone, {
    workspacePlugin: { projectId: project, remove: "dev" },
  });
  expect(
    applyServerSettingsWirePatch(desktop, diffServerSettingsWire(phone, removed)).workspacePlugins,
  ).toEqual({});
});

it("normalizes browser input and re-enables a quick pin without duplicating it", () => {
  expect(workspaceBrowserUrl("localhost:3000/app?q=1#tab")).toBe(
    "http://localhost:3000/app?q=1#tab",
  );
  expect(workspaceBrowserUrl("javascript:alert(1)")).toBeNull();
  const pin = workspaceInstallation(project, "file", ".\\src\\main.ts", [], () => "pin");
  if (!pin || !("install" in pin)) throw new Error("Expected a file pin");
  expect(pin.install.sidebar).toEqual([{ type: "file", path: "src/main.ts" }]);
  expect(
    workspaceInstallation(
      project,
      "file",
      "src/main.ts",
      [{ ...pin.install, enabled: false }],
      () => "second",
    ),
  ).toEqual({ projectId: project, id: "pin", enabled: true });
});

it("round trips the editable TSX source and requires a valid placement and ID", () => {
  const paste = (source: string) =>
    workspaceInstallation(project, "plugin", source, [], () => "unused");
  const change = paste(studioExample);
  if (!change || !("install" in change)) throw Error("Missing clip studio");
  expect(change.install.program?.placement).toBe("panel");
  expect(
    clientRpcRequiredScopes(WS_METHODS.workspaceBundle, {
      projectId: project,
      id: change.install.id,
      source: studioExample,
      platform: "mobile",
    }),
  ).toEqual([AuthSettingsWriteScope]);
  expect(workspacePluginSource({ ...change.install, enabled: true, data: "{}", revision: 1 })).toBe(
    studioExample,
  );
  expect(paste("// @t3 other plugin Test\nexport default ()=> <View/>")).toBeNull();
  expect(paste("// @t3 sidebar ../outside Test\nexport default ()=> <View/>")).toBeNull();
  expect(paste(studioExample + "x".repeat(65536))).toBeNull();
});

it("requires both file scopes and a finite, forward range inside a local video", () => {
  const clip = { threadId: ThreadId.make("test"), path: "shot/test.MOV", start: 0.1, end: 4 };
  const decode = Schema.decodeUnknownSync(WorkspaceClip);
  expect(decode(clip)).toEqual(clip);
  expect(clientRpcRequiredScopes(WS_METHODS.workspaceExportClip, clip)).toEqual([
    AuthFilesystemReadScope,
    AuthFilesystemWriteScope,
  ]);
  for (const override of [
    { end: 0.1 },
    { start: -1 },
    { end: Infinity },
    { path: "../video.mp4" },
    { path: "~/file.mp4" },
    { path: "input.txt" },
  ]) {
    expect(() => decode({ ...clip, ...override })).toThrow();
  }
});

it("rejects scripts on pins, malformed manifests, credentials and unsafe paths", () => {
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,x",
    "file:///tmp/test",
    "https://u:p@host/",
  ]) {
    expect(add({ ...exampleWorkspacePlugin, sidebar: [{ type: "browser", url }] })).toBeNull();
  }
  for (const path of ["../x", "a/../x", "/tmp/x", "C:\\tmp\\x", "\\\\host\\x", "a//b", "a\nb"]) {
    expect(workspaceInstallation(project, "file", path, [], () => "pin")).toBeNull();
  }
  for (const extra of [
    { apiVersion: 2 },
    { script: "run()" },
    { sidebar: [] },
    { sidebar: [{ type: "file", path: "x", onClick: "run()" }] },
    { sidebar: Array.from({ length: 41 }, (_, i) => ({ type: "file", path: String(i) })) },
  ]) {
    expect(add({ ...exampleWorkspacePlugin, ...extra })).toBeNull();
  }
});
