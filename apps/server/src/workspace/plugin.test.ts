import { ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { evaluateWorkspacePlugin } from "./plugin.ts";

const input = {
  id: "counter",
  projectId: ProjectId.make("project"),
  platform: "mobile",
  revision: 1,
} as const;

it("isolates each program and allows a custom component to commit a field value", async () => {
  const source = `function Count({n}: {n:number}) { return <title>Take {n}</title>; }
    export default function App({state,setState}) {
      if ([typeof fetch, typeof process, typeof require, typeof document].some(t=>t!=="undefined")) throw Error("Host global");
      return <stack><Count n={state.take ?? 0}/><field label="Take" value={state.take} onSubmit={s=>setState({take:Number(s)})}/></stack>;
    }`;
  const event = await evaluateWorkspacePlugin(source, "{}", { ...input, action: 0, value: "9" });
  expect(event).toEqual({
    root: {
      tag: "stack",
      children: [
        { tag: "title", label: "Take 9" },
        { tag: "field", action: 0, label: "Take", value: "9" },
      ],
    },
    data: '{"take":9}',
  });
  expect((await evaluateWorkspacePlugin(source, "{}", input)).data).toBe("{}");
});

it("rejects invalid or dangerous output and recovers after a runaway program", async () => {
  for (const body of [
    "while (true) {}",
    'return <browser url="javascript:alert(1)">Go</browser>',
    'return <file path="../outside">Open</file>',
    'return <video path="~/private.mp4"/>',
    'return <video path="movie.m3u8"/>',
    "return <stack>{Array(256).fill(<text>X</text>)}</stack>",
    'return require("fs")',
    'return <stack style={{backgroundColor:"url(https://example.com)"}}/>',
    'return <text style={{position:"absolute"}}>Outside</text>',
    "return <unknown/>",
    "setState({wrong:true}); return <text>x</text>",
  ]) {
    await expect(
      evaluateWorkspacePlugin("export default function App({setState}){" + body + "}", "{}", input),
    ).rejects.toThrow();
  }
  await expect(
    evaluateWorkspacePlugin("export default () => <text>Ready</text>", "{}", input),
  ).resolves.toEqual({ root: { tag: "text", label: "Ready" }, data: "{}" });
});
