import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { compileWorkspacePlugin } from "./plugin.ts";

it.layer(NodeServices.layer)("workspace plugin builds", (it) => {
  it.effect("transforms TSX without evaluating top-level code or supplying a second React", () =>
    Effect.gen(function* () {
      const source =
        'import {useState} from "react";throw Error("not on the host");export default function App(){const [count]=useState<number>(3);return <button>{count}</button>}';
      const result = yield* compileWorkspacePlugin({ source, platform: "desktop" });
      if (!("code" in result) || !result.code) throw Error("Expected compiled TSX");
      assert.include(result.code, 'require("react")');
      assert.include(result.code, 'require("react/jsx-runtime")');
      assert.include(result.code, "not on the host");
    }),
  );
  it.effect("rejects undeclared or host imports and non-registry package sources", () =>
    Effect.gen(function* () {
      for (const source of [
        'import x from "../package.json";export default x',
        'import x from "node:fs";export default x',
        'import x from "unlisted";export default x',
        'import x from "https://example.com/app.js";export default x',
        "// @npm lib@file:../local\nexport default ()=>null",
        "// @npm lib@latest\nexport default ()=>null",
        "// @npm react@19.3.0\nexport default ()=>null",
        "// @npm @t3/web@1.0.0\nexport default ()=>null",
        'import page from "@t3/web";export default ()=>page',
        "export default ()=>null\n// @web\n",
        "export default ()=>null\n// @web\nexport function Web(){}\n// @web\nexport const X=0",
        "export default function App(){return <View>",
      ]) {
        const result = yield* compileWorkspacePlugin({ source, platform: "mobile" });
        assert.isTrue("error" in result, source);
      }
    }),
  );
});
