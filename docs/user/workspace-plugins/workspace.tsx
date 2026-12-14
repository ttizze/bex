// @t3 sidebar focus Focus
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Button, File, Browser, Field, WebView, type WorkspaceProps } from "@t3/plugin";

function useDisclosure() {
  const [open, setOpen] = useState(false);
  return { open, toggle: () => setOpen((value) => !value) };
}

export default function Focus({ state, setState, platform }: WorkspaceProps<{ port: number }>) {
  const { open, toggle } = useDisclosure();
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const port = state.port ?? 3000;
  const url = "http://localhost:" + port;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ backgroundColor: "#16283A", borderRadius: 16, padding: 12, gap: 12 }}>
        <Text style={{ color: "#A7F3D0", fontSize: 18, fontWeight: "600" }}>Focus</Text>
        <View
          style={{
            flexDirection: platform === "mobile" ? "column" : "row",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <File path="README.md" label="Readme" />
          <Browser url={url} label={"Preview " + port} />
          <Button
            label={preview ? "Hide preview" : "Show inline"}
            onPress={() => setPreview(!preview)}
          />
        </View>
        <Pressable accessibilityRole="button" onPress={toggle} style={{ paddingVertical: 8 }}>
          <Text style={{ color: "#DEEDFF" }}>{open ? "Hide options" : "Options"}</Text>
        </Pressable>
      </View>
      {preview && <WebView title="Local preview" url={url} height={240} />}
      {open && (
        <Field
          label="Port"
          value={port}
          onSubmit={(value) => {
            const next = Number(value);
            if (!Number.isInteger(next) || next < 1 || next > 65535)
              return setError("Enter a port from 1 to 65535");
            setError("");
            void setState({ port: next });
          }}
        />
      )}
      {error ? <Text style={{ color: "#D35041" }}>{error}</Text> : null}
    </View>
  );
}
