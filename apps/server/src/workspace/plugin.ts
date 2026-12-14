import {
  WorkspaceNode,
  WorkspaceStateJson,
  type WorkspaceEvent,
  type WorkspaceView,
  type WorkspaceViewInput,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { ServerSettingsService } from "../serverSettings.ts";

// Keep the compiler and embedded WASM off the host startup path.
const loadRuntime = async () => {
  const [engine, { transform }] = await Promise.all([
    import("quickjs-emscripten-core").then(({ newQuickJSWASMModuleFromVariant }) =>
      newQuickJSWASMModuleFromVariant(import("@jitl/quickjs-singlefile-cjs-release-sync")),
    ),
    import("sucrase"),
  ]);
  return { engine, transform };
};
let runtime: ReturnType<typeof loadRuntime> | undefined;

// No host objects, module loader or callbacks cross the VM boundary. Recreate the
// handlers from the same settings revision for each event, then drop the entire VM.
const bridge = `
const exports = {};
const handlers = [];
function jsx(tag, props, ...children) {
  props = props || {};
  children = children.flat(Infinity).filter(v=>v != null && typeof v !== "boolean");
  if (typeof tag === "function") return tag({...props,children});
  if (["stack","row","card"].includes(tag)) return {tag,children,style:props.style};
  const label = String(props.label ?? children.join("") ).trim();
  if (tag === "button" || tag === "field") {
    const handler = tag === "button" ? props.onPress : props.onSubmit;
    if (typeof handler !== "function") throw new Error(tag + " requires an event handler");
    const action = handlers.push(props.disabled ? null : handler) - 1;
    return tag === "field" ? {tag,label,action,value:String(props.value ?? "")} :
      {tag,label,action,primary:!!props.primary,disabled:!!props.disabled};
  }
  if (tag === "browser") return {tag,label:label || props.url,url:props.url};
  if (tag === "file") return {tag,label:label || props.path,path:props.path};
  if (tag === "video") return {tag,path:props.path,start:props.start ?? 0,end:props.end ?? 0};
  if (tag === "copy") return {tag,label,value:props.value};
  return {tag,label,style:props.style};
}
function render() {
  handlers.length = 0;
  let writing = false;
  const setState = patch => {
    if (!writing) throw new Error("setState must run inside an event");
    state = {...state, ...patch};
  };
  const root = exports.default({state, setState, platform:input.platform});
  if (input.action === undefined) return {root};
  const fn = handlers[input.action];
  if (!fn) throw new Error("This control is unavailable");
  writing = true;
  fn(input.value);
  writing = false;
  delete input.action;
  return render();
}
`;
const decodeResult = Schema.decodeUnknownSync(
  Schema.Struct({
    root: WorkspaceNode,
    data: WorkspaceStateJson,
  }),
);

function checkTree(root: unknown) {
  let count = 0;
  function visit(node: unknown, depth: number) {
    if (++count > 256 || depth > 16) throw new Error("Plugin layout is too large");
    if (node && typeof node === "object" && "children" in node && Array.isArray(node.children)) {
      for (const child of node.children) visit(child, depth + 1);
    }
  }
  visit(root, 0);
}

export async function evaluateWorkspacePlugin(
  source: string,
  data: string,
  input: WorkspaceEvent | WorkspaceViewInput,
) {
  const { engine, transform } = await (runtime ??= loadRuntime());
  const { code } = transform(source, {
    transforms: ["typescript", "jsx", "imports"],
    jsxPragma: "jsx",
    jsxFragmentPragma: '"stack"',
    production: true,
  });
  const vm = engine.newContext();
  try {
    vm.runtime.setMemoryLimit(8 * 1024 * 1024);
    vm.runtime.setMaxStackSize(256 * 1024);
    let ticks = 0;
    vm.runtime.setInterruptHandler(() => ++ticks > 1000);
    const result = vm.evalCode(
      `(() => {
      "use strict";
      const input=${JSON.stringify(input)};
      let state=JSON.parse(${JSON.stringify(data)});
      ${bridge}
      try {
        (function(){
          ${code}
        })();
        const {root}=render();
        return JSON.stringify({root,data:JSON.stringify(state)});
      } catch (err) {return JSON.stringify({error:String(err).slice(0,240)});}
    })()`,
      "workspace-plugin.js",
      { type: "global" },
    );
    if (result.error) {
      result.error.dispose();
      throw new Error("Plugin exceeded its execution limit or failed to load");
    }
    const text = result.value.consume((value) =>
      vm.typeof(value) === "string" ? vm.getString(value) : "",
    );
    if (!text || text.length > 131072) throw new Error("Invalid or oversized plugin output");
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) throw new Error("Invalid plugin result");
    if ("error" in parsed && typeof parsed.error === "string")
      throw new Error(parsed.error.slice(0, 240));
    if ("root" in parsed) checkTree(parsed.root);
    return decodeResult(parsed, { onExcessProperty: "error" });
  } finally {
    vm.dispose();
  }
}

export const workspacePluginRequest = Effect.fn("workspace.plugin")(function* (
  service: Pick<ServerSettingsService["Service"], "getSettings" | "updateSettings">,
  input: WorkspaceViewInput | WorkspaceEvent,
) {
  const { projectId, id, revision } = input;
  const settings = yield* service.getSettings;
  const plugin = settings.workspacePlugins[projectId]?.find((item) => item.id === id);
  if (!plugin?.program || !plugin.enabled || (plugin.revision ?? 0) !== revision) {
    return { error: "Plugin changed or is unavailable. Reopen it." } satisfies WorkspaceView;
  }
  const { source } = plugin.program;
  const result = yield* Effect.tryPromise({
    try: () => evaluateWorkspacePlugin(source, plugin.data ?? "{}", input),
    catch: (error) =>
      error instanceof Error ? error.message.slice(0, 320) : "Unable to render plugin",
  }).pipe(Effect.match({ onFailure: (error) => ({ error }), onSuccess: (value) => value }));
  if ("error" in result) return result;
  if ("action" in input && result.data !== plugin.data) {
    const saved = yield* service.updateSettings({
      workspacePlugin: { projectId, id, revision, data: result.data },
    });
    const updated = saved.workspacePlugins[projectId]?.find((item) => item.id === id);
    if (updated?.data !== result.data || updated.revision !== revision + 1)
      return { error: "Workspace changed. Retry the action." };
  }
  return { root: result.root };
});
