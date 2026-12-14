// @t3 sidebar focus Focus
export default function Focus({
  state,
  setState,
  platform,
}: WorkspaceProps<{ port: number; details: boolean }>) {
  const port = state.port ?? 3000;
  const Links = platform === "mobile" ? "stack" : "row";
  return (
    <stack>
      <card style={{ backgroundColor: "#16283A", padding: 12, gap: 10 }}>
        <title style={{ color: "#A7F3D0", fontSize: 18 }}>Focus</title>
        <Links>
          <file path="README.md">Readme</file>
          <browser url={"http://localhost:" + port}>Preview {port}</browser>
        </Links>
        <button onPress={() => setState({ details: !state.details })}>
          {state.details ? "Hide options" : "Options"}
        </button>
      </card>
      {state.details && (
        <field
          label="Port"
          value={port}
          onSubmit={(value) => {
            const next = Number(value);
            if (!Number.isInteger(next) || next < 1 || next > 65535) throw Error("Invalid port");
            setState({ port: next });
          }}
        />
      )}
    </stack>
  );
}
