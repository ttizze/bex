// @t3 panel manga 漫画
import { useState as useNativeState } from "react";
import { View, useWindowDimensions } from "react-native";
import { WebView, Copy, File as ProjectFile, type WorkspaceProps, type WebProps } from "@t3/plugin";
import editor from "@t3/web";

export default function Manga({ state, setState, platform }: WorkspaceProps<{ book: Book }>) {
  const [action, show] = useNativeState({ prompt: "", path: "" });
  const { height } = useWindowDimensions();
  return (
    <View style={{ gap: 8 }}>
      <WebView
        title="漫画原稿"
        html={editor}
        height={Math.max(475, Math.min(1000, height - (platform === "mobile" ? 216 : 160)))}
        data={state.book ?? null}
        onMessage={(event) => {
          if (!event || typeof event !== "object") return;
          if (
            "book" in event &&
            event.book &&
            typeof event.book === "object" &&
            "pages" in event.book &&
            Array.isArray(event.book.pages) &&
            JSON.stringify({ book: event.book }).length <= 16384
          ) {
            void setState({ book: event.book as Book });
          }
          if (
            "prompt" in event &&
            typeof event.prompt === "string" &&
            "path" in event &&
            typeof event.path === "string"
          ) {
            show({ prompt: event.prompt, path: event.path });
          }
        }}
      />
      {action.prompt ? <Copy label="AIへの指示をコピー" value={action.prompt} /> : null}
      {action.path ? <ProjectFile path={action.path} label="プロジェクトの原稿を開く" /> : null}
    </View>
  );
}

// @web
import { useEffect, useRef, useState, type PointerEvent as Pen, type ReactNode } from "react";

type Rect = [number, number, number, number];
type Mark = { id: string; box: Rect; text: string; done?: boolean };
type Edition = { id: string; name: string; url?: string; marks: Mark[] };
type Page = {
  id: string;
  versions: Edition[];
  active: number;
  stage: number;
  lines?: string;
  plan?: string;
  reaction?: string;
};
type Book = {
  title: string;
  pages: Page[];
  demo?: boolean;
  folder?: string;
  characters?: string;
  world?: string;
  clues?: string;
};
type Files = Record<string, string>;
const stages = ["ネーム", "下描き", "線画", "仕上げ", "完成"];
const tabs = ["原稿", "ネーム", "セリフ", "資料", "読者"] as const;
type Tab = (typeof tabs)[number];
type Mode = "単頁" | "見開き" | "縦読み" | "比較";
type Popup = "追加" | "別案" | "赤入れ" | "履歴" | "編集" | "作品" | "指示" | "削除" | "新規";
const current = (p: Page) => p.versions[p.active]!;
const unresolved = (p: Page) => current(p).marks.filter((m) => !m.done);
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join("-");
const number = (i: number) => String(i + 1).padStart(2, "0");
function newPage(v: Edition): Page {
  return { id: uid(), versions: [v], active: 0, stage: 0 };
}
const example: Book = {
  demo: true,
  title: "月あかり便　第一話",
  characters:
    "ルウ｜夜だけ働く黒猫の配達員。赤いマフラーを巻く。言葉は短く、静かに。\n灯台守｜島で最後まで明かりを灯す人。",
  world: "満月の夜だけ、海の上に線路が現れる。終点の灯台は十年前から無人。",
  clues: "宛名のない手紙の封には、ルウの足跡と同じ印がある。",
  pages: [
    {
      id: "a",
      stage: 3,
      lines: "ルウ「今夜も、来た。」",
      plan: "大きな月。海に架かる線路と、猫のシルエット。",
      active: 1,
      versions: [
        { id: "sketch", name: "01-下描き.png", marks: [] },
        { id: "moon", name: "01-夜の駅.png", marks: [] },
      ],
    },
    {
      id: "b",
      stage: 2,
      lines: "ルウ「宛名が、ない。」",
      plan: "差出人のいない手紙を見つける。",
      active: 0,
      versions: [{ id: "letter", name: "02-手紙.png", marks: [] }],
    },
    {
      id: "c",
      stage: 1,
      lines: "ルウ「灯台に、光？」",
      plan: "消えたはずの明かりが灯る。",
      active: 0,
      versions: [{ id: "light", name: "03-灯台.png", marks: [] }],
    },
  ],
};

// Original, self-contained sample art. Each edition stays addressable after page reordering.
function Illustration({ id }: { id: string }) {
  const sketch = id === "sketch",
    letter = id === "letter",
    last = id === "light";
  const ink = sketch ? "#8295a1" : "#1b202c",
    paper = "#fffef7",
    mid = sketch ? "#c9d4de" : "#687180";
  const moon = last ? 280 : sketch ? 200 : 121;
  const rand = (n: number) => Math.abs(Math.sin(n * 73.45) * 976.441) % 1;
  const line = letter ? "宛名が、ない。" : last ? "灯台に、光？" : "今夜も、来た。";
  return (
    <svg
      viewBox="0 0 400 560"
      width="100%"
      style={{ display: "block", background: paper }}
      aria-label="月あかり便の原稿"
      role="img"
    >
      <rect x="13" y="13" width="374" height="284" fill={ink} />
      {Array.from({ length: 50 }, (_, i) => (
        <circle
          key={i}
          cx={21 + rand(i + 4) * 357}
          cy={18 + rand(i + 91) * 154}
          r={i % 7 === 0 ? 1.8 : 0.75}
          fill={paper}
        />
      ))}
      <circle cx={moon} cy="112" r={sketch ? 51 : 78} fill={paper} />
      {[
        [-33, -37, 19],
        [-45, -12, 9],
        [36, 21, 14],
        [22, 38, 8],
      ].map(([x, y, r]) => (
        <circle key={x} cx={moon + x} cy={112 + y} r={r} fill={ink} opacity=".075" />
      ))}
      <path
        d="M14 139 L78 134 112 126 164 132 224 136 117 139ZM178 92L237 90 270 82 300 88 383 92Z"
        fill={mid}
      />
      <path
        d="M14 198L44 183 65 187 92 176 118 181 146 170 184 179 223 156 283 174 326 160 387 180V220H14Z"
        fill={mid}
      />
      <g fill={ink}>
        {Array.from({ length: 34 }, (_, i) => (
          <rect key={i} x={14 + i * 11} width="11" y={174 + rand(i) * 26} height="38" />
        ))}
      </g>
      <path d="M14 212H386V292H14Z" fill={ink} />
      {Array.from({ length: 78 }, (_, i) => (
        <path
          key={i}
          d={`M${24 + rand(i + 6) * 319} ${207 + rand(i + 23) * 76}h${rand(i + 222) * 34 + 1}`}
          stroke={paper}
          strokeWidth={i % 3 ? 0.8 : 1.6}
          opacity={i % 5 === 0 ? 1 : 0.45}
        />
      ))}
      <path d="M162 296L281 197 222 296Z" fill={paper} />
      <path d="M171 296L281 197 211 296" stroke={ink} fill="none" strokeWidth="2" />
      {Array.from({ length: 16 }, (_, i) => {
        const y = (i / 16) ** 2 * 99;
        return (
          <path
            key={i}
            d={`M${281 - y * 1.25} ${197 + y}h${y * 0.7}`}
            stroke={ink}
            strokeWidth={1 + y / 35}
          />
        );
      })}
      <g transform="translate(278 135)" fill={paper}>
        <path d="M-9 60L-4 17H5L11 60ZM-7 15V5L0 0 8 5V15Z" />
        <path d="M0 62V47M-5 31H6" stroke={ink} strokeWidth="4" />
        {last ? <path d="M0 10L-243 -55V14Z" opacity=".72" /> : null}
      </g>
      <path d="M13 309H163V547H13ZM174 309H387V547H174Z" fill={ink} />
      <path d="M17 313H159V543H17Z" fill={paper} />
      {Array.from({ length: 22 }, (_, i) => (
        <path
          key={i}
          d={`M${18 + i * 6.5} 313l${(11 - i) * 3} ${38 + rand(i) * 75}`}
          stroke={mid}
          strokeWidth=".8"
        />
      ))}
      <g
        transform={
          letter ? "translate(84 435) rotate(-18) scale(1.12)" : "translate(86 455) rotate(-13)"
        }
      >
        <rect x="-51" y="-35" width="102" height="70" fill={paper} stroke={ink} strokeWidth="3" />
        <path
          d="M-51 -35L0 4 51 -35M-51 35L-13 -5M51 35L13 -5"
          stroke={ink}
          strokeWidth="2"
          fill="none"
        />
        <circle r="11" fill={ink} />
        <circle r="5" fill={paper} />
      </g>
      <g transform="translate(178 313)">
        <path fill={mid} d="M0 0H205V230H0Z" />
        {Array.from({ length: 33 }, (_, i) => (
          <path key={i} d={`M0 ${i * 6.7}l205 -68`} stroke={paper} opacity=".5" />
        ))}
        <path
          d="M21 230Q24 188 55 166Q9 154 21 108L21 54 63 83Q87 75 109 82L148 54 145 117Q150 150 112 167Q142 192 148 230Z"
          fill={ink}
          stroke={paper}
          strokeWidth="2"
        />
        {[54, 110].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy={letter ? 130 : 120} rx="14" ry={last ? 17 : 12} fill={paper} />
            <ellipse cx={x + (last ? 5 : -4)} cy={letter ? 133 : 117} rx="5" ry="9" fill={ink} />
          </g>
        ))}
        <path
          d="M77 137h10l-5 5ZM1 133L38 138 1 137M13 151L38 145 14 154M122 139L163 130 162 133M122 145L164 149 164 152"
          fill={paper}
        />
        <path
          d="M41 166Q70 178 124 165L130 182L100 187Q153 192 192 169L180 189 198 192Q157 209 89 190L42 184Z"
          stroke={ink}
          strokeWidth="3"
          fill={sketch ? paper : "#cf4939"}
        />
      </g>
      <ellipse cx="348" cy="108" rx="27" ry="78" fill={paper} stroke={ink} strokeWidth="2" />
      <text
        x="348"
        y={108 - (line.length - 1) * 9}
        textAnchor="middle"
        fill={ink}
        fontSize="16"
        fontWeight="bold"
        fontFamily="serif"
      >
        {[...line].map((ch, i) => (
          <tspan key={ch} x="348" dy={i ? 18 : 5}>
            {ch}
          </tspan>
        ))}
      </text>
      <text x="200" y="557" textAnchor="middle" fontSize="8" fill={ink}>
        {letter ? "02" : last ? "03" : "01"}
      </text>
    </svg>
  );
}

// Hash the bytes, not the file name. Two exports called 01.png must not inherit each other's notes.
async function identify(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let a = 2166136261,
    b = 0x9e3779b9;
  for (const byte of bytes) {
    a = Math.imul(a ^ byte, 16777619);
    b = Math.imul(b ^ byte, 0x5bd1e995);
    b ^= b >>> 15;
  }
  return [file.size, a >>> 0, b >>> 0].map((n) => n.toString(36)).join("-");
}
function point(event: Pen<HTMLDivElement>) {
  const r = event.currentTarget.getBoundingClientRect();
  const percent = (value: number) => Math.min(100, Math.max(0, Math.round(value * 1000) / 10));
  return [
    percent((event.clientX - r.left) / r.width),
    percent((event.clientY - r.top) / r.height),
  ] as const;
}
function Area({ box, children }: { box: Rect; children?: ReactNode }) {
  const [x, y, w, h] = box;
  return (
    <span className="area" style={{ left: x + "%", top: y + "%", width: w + "%", height: h + "%" }}>
      {children}
    </span>
  );
}
const isExample = (edition: Edition) => ["moon", "sketch", "letter", "light"].includes(edition.id);
function Art({
  edition,
  files,
  draw,
  mark,
  plain = false,
}: {
  edition: Edition;
  files: Files;
  draw?: (box: Rect) => void;
  mark?: (n: number) => void;
  plain?: boolean;
}) {
  const src = edition.url || files[edition.id];
  const [ratio, setRatio] = useState(400 / 560);
  const [bad, fail] = useState("");
  const [box, preview] = useState<Rect>();
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const measure = (e: Pen<HTMLDivElement>): Rect => {
    const [x, y] = point(e),
      p = start.current!;
    return [Math.min(x, p.x), Math.min(y, p.y), Math.abs(x - p.x), Math.abs(y - p.y)].map(
      (n) => Math.round(n * 10) / 10,
    ) as Rect;
  };
  const sample = isExample(edition);
  if (!sample && (!src || bad === src))
    return (
      <div className="missing">
        <b>{edition.name}</b>
        {src ? "画像を開けません" : "「画像を再読込」で同じ原稿を選択"}
      </div>
    );
  return (
    <div
      style={{ maxWidth: `calc(var(--fit) * ${ratio})` }}
      className={"art" + (draw ? " draw" : "")}
      onPointerDown={(e) => {
        if (!draw || !e.isPrimary || e.button !== 0) return;
        const [x, y] = point(e);
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x, y, id: e.pointerId };
        preview([x, y, 0, 0]);
      }}
      onPointerMove={(e) => {
        if (start.current?.id === e.pointerId) preview(measure(e));
      }}
      onLostPointerCapture={() => {
        start.current = null;
        preview(undefined);
      }}
      onPointerUp={(e) => {
        if (start.current?.id !== e.pointerId) return;
        const region = measure(e);
        start.current = null;
        preview(undefined);
        if (region[2] >= 2 && region[3] >= 2) draw?.(region);
      }}
    >
      {sample ? (
        <Illustration id={edition.id} />
      ) : (
        <img
          draggable={false}
          alt={edition.name}
          loading="lazy"
          onLoad={({ currentTarget: img }) => setRatio(img.naturalWidth / img.naturalHeight)}
          src={src}
          referrerPolicy="no-referrer"
          onError={() => fail(src)}
        />
      )}
      {!plain &&
        edition.marks.map((m, i) =>
          m.done ? null : (
            <Area key={m.id} box={m.box}>
              {mark && !draw ? (
                <button aria-label={"赤入れ " + (i + 1)} onClick={() => mark(i)}>
                  {i + 1}
                </button>
              ) : null}
            </Area>
          ),
        )}
      {box ? <Area box={box} /> : null}
    </div>
  );
}

const css = `
*{box-sizing:border-box}
:root{color-scheme:light dark;--paper:#fffefa;--ink:#222325;--muted:#69675f;--line:#e0ded7;--soft:#f2f1ec;--accent:#b83931;--rose:#fff0e9;--green:#287351;--shade:#151820}
@media(prefers-color-scheme:dark){:root{--paper:#202124;--ink:#f5f3ec;--muted:#bcb9b1;--line:#404044;--soft:#2d2e32;--accent:#ff9388;--rose:#442d2b;--green:#7cd3ad;--shade:#101114}}
body{margin:0;overflow:hidden;font:13px/1.55 system-ui,-apple-system,"Hiragino Sans",sans-serif;color:var(--ink);background:var(--paper);-webkit-tap-highlight-color:transparent}
main{height:100dvh;display:flex;flex-direction:column;position:relative;isolation:isolate}
button,input,textarea,select{font:inherit;color:inherit}
button,select{border:1px solid var(--line);background:var(--paper);border-radius:8px;padding:6px 10px;min-height:34px;font-weight:550;cursor:pointer;white-space:nowrap;touch-action:manipulation}
button:disabled{opacity:.37;cursor:default}
button:hover:not(:disabled){border-color:var(--muted)}
button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:-1px}
button.solid{background:var(--ink);color:var(--paper);border-color:transparent}
button.red,button.on{color:var(--accent);background:var(--rose);border-color:transparent}
button.flat{background:none;border:none;color:var(--muted);padding:4px}
.row,.tools,.tabs,.actions,header,footer{display:flex;align-items:center;gap:7px}
.row,.actions{flex-wrap:wrap}.actions{justify-content:flex-end}
header{padding:10px 2px 8px}.emblem{display:grid;place-items:center;flex:none;width:30px;height:31px;background:#ba3e32;color:white;font:700 20px serif;border-radius:7px;transform:rotate(-4deg)}
.title{padding:0 2px;border:none;background:none;min-width:0;flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;font-size:15px;font-weight:700}
.grow{flex:1;min-width:0}.small,small{font-size:11px;color:var(--muted)}.progress{display:flex;gap:3px;height:3px}.progress i{flex:1;background:var(--line);border-radius:4px}.progress i.finished{background:var(--green)}.progress i.active{background:var(--accent)}
.tabs{gap:0;border-bottom:1px solid var(--line)}
.tabs button{flex:1;min-width:0;font-size:13px;letter-spacing:.025em;border:0;border-radius:0;background:none;padding:10px 0;color:var(--muted);border-bottom:2px solid transparent}
.tabs button[aria-selected=true]{border-color:var(--accent);color:var(--accent);font-weight:700}
.tools{padding:7px 0;justify-content:space-between;gap:3px}
.tools button{flex:1;border:0;padding:5px 6px;background:transparent;font-size:12px}
.tools button[aria-pressed=true]{background:var(--soft)}
.tools button.red{background:var(--rose)}.tools button.inking{background:#b73a30;color:white}
.viewport,.scroll{min-height:0;overflow:auto;overscroll-behavior:contain;flex:1}
.viewport{container-type:size;background:var(--shade);border-radius:10px;position:relative;display:flex;flex-direction:column;padding:10px;gap:10px}
.fit{--fit:100cqh}.compare{--fit:calc(100cqh - 26px)}.zoom{width:170%}.sheets{display:flex;align-items:center;gap:3px;justify-content:center;margin:auto 0;flex:none}
.leaf{width:100%;flex:none;position:relative}.leaf>.art{margin:auto}.pair .leaf{width:calc(50% - 2px)}
.leaf>small{display:block;text-align:center;color:#ddd;margin:4px 0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.art{width:100%;position:relative;user-select:none;-webkit-touch-callout:none;-webkit-user-select:none;line-height:0}.art img{display:block;width:100%;min-height:12px}.art.draw{touch-action:none;cursor:crosshair}
.area{position:absolute;display:block;border:2px solid #fa493c;background:#ed2a241a;box-shadow:0 0 0 1px #fff9;pointer-events:none}
.area button{pointer-events:auto;position:absolute;top:0;left:0;border:none;border-radius:20px;background:#cd352d;color:white;line-height:1;padding:0;width:24px;height:24px;min-height:0}
.missing{padding:16px 8px;display:grid;text-align:center;align-content:center;gap:8px;aspect-ratio:5/7;background:var(--soft);color:var(--muted);overflow-wrap:anywhere;font-size:12px}
.strip{position:relative;display:flex;gap:7px;overflow-x:auto;padding:7px 1px 1px;flex:none;scrollbar-width:thin}
.strip button{width:39px;min-height:44px;flex:none;padding:2px;border:2px solid transparent;overflow:hidden;border-radius:5px;color:var(--muted);font:11px system-ui}
.strip .art,.strip .missing{height:45px;overflow:hidden;pointer-events:none}
.strip .missing{font-size:0;padding:0;width:100%}.strip button[aria-current=true]{border-color:var(--accent);color:var(--accent)}
.strip .more{width:auto;padding:0 10px;background:var(--soft);font-size:12px}
footer{gap:5px;padding:8px 0 1px;flex-wrap:wrap}
footer button,footer select{padding:6px 8px;font-size:12px}
.step{font-size:19px!important;line-height:1;min-width:33px}.counter{font-size:12px;font-variant-numeric:tabular-nums;text-align:center}
h3,h4,p{margin:0}h3{font-size:16px}h4{font-size:14px}p{white-space:pre-line;overflow-wrap:anywhere}
.scroll{padding:10px 2px 14px}.stack{display:flex;flex-direction:column;gap:10px}
.card{border-radius:10px;background:var(--soft);padding:11px;border:1px solid transparent;overflow-wrap:anywhere}
.card.chosen{border-color:var(--accent)}
.thumb{width:65px;flex:none;max-height:104px;overflow:hidden;padding:2px;border-radius:5px}
.thumb .missing{font-size:0;padding:0}.tag{color:var(--accent);font-size:11px;font-weight:700}
label{font-size:12px;font-weight:600;display:block}
input,textarea{display:block;width:100%;font-size:16px;font-weight:400;border-radius:7px;background:var(--paper);border:1px solid var(--line);margin:4px 0 0;padding:9px}
textarea{resize:vertical;min-height:84px;line-height:1.5}
input[type=file]{font-size:12px}
.shade{position:absolute;inset:0;z-index:2;background:#0e10196b;display:flex;align-items:end}
.dialog{width:100%;max-height:97%;overflow:auto;overscroll-behavior:contain;background:var(--paper);border-radius:14px 14px 0 0;padding:14px 12px;border:1px solid var(--line)}
.status{background:var(--rose);color:var(--accent);border-radius:6px;padding:6px 9px;font-size:12px;overflow-wrap:anywhere}
.alert{position:absolute;top:0;left:0;right:0;z-index:4;box-shadow:0 5px 12px #0001}
@media(max-width:340px){header{gap:4px}.title{font-size:13px}button,select{padding:5px 7px}footer button,footer select{padding:5px 6px}.tools button{padding:4px}.dialog{padding:10px}}
`;
function Note({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  return (
    <div className="shade">
      <div
        className="dialog stack"
        role="dialog"
        aria-label={title}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
      >
        <div className="row">
          <h3 className="grow">{title}</h3>
          <button className="flat" onClick={close}>
            閉じる
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Entry({
  label,
  value = "",
  change,
  rows,
  placeholder,
}: {
  label: string;
  value?: string;
  change: (text: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <label>
      {label}
      {rows ? (
        <textarea
          rows={rows}
          value={value}
          placeholder={placeholder}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <input value={value} placeholder={placeholder} onChange={(e) => change(e.target.value)} />
      )}
    </label>
  );
}
function pathFor(book: Book, version: Edition) {
  return (book.folder?.trim() ? book.folder.trim().replace(/\/+$/, "") + "/" : "") + version.name;
}
function brief(book: Book, n: number, reading: boolean) {
  const p = book.pages[n];
  const page = (i: number) => {
    const edition = current(book.pages[i]);
    return "P." + number(i) + "　" + (edition.url ?? pathFor(book, edition));
  };
  if (reading)
    return [
      "漫画『" + book.title + "』を初めて読む人として、次の原稿を順番に読んでください。",
      ...book.pages.slice(0, n + 1).map((_, i) => page(i)),
      "ここまでのページだけを開き、先の原稿・脚本・設定資料には触れないでください。ページごとに、理解できた事実、気になる謎、つまずいた箇所、次をめくりたくなる理由を記録してください。読めない画像は推測せず知らせてください。",
    ].join("\n");
  return [
    "漫画『" + book.title + "』の修正をお願いします。",
    page(n) + "（採用版 v" + (p.active + 1) + "）",
    book.demo
      ? "見本のため画像は別途添付します。"
      : "原稿を確認できない場合は画像の添付を求めてください。",
    p.plan && "ネーム：" + p.plan,
    p.lines && "セリフ：" + p.lines,
    ...unresolved(p).map(
      ({ box: [x, y, w, h], text }, i) =>
        `${i + 1}. 左上原点、画像全体に対して左${x}%・上${y}%・幅${w}%・高さ${h}%：${text}`,
    ),
    book.characters && "登場人物：" + book.characters,
    book.world && "世界観：" + book.world,
    book.clues && "伏線：" + book.clues,
    "指定外のコマは維持し、元のファイルを上書きせず、比較用に別名で保存してください。",
  ]
    .filter(Boolean)
    .join("\n");
}

export function Web({ data, send }: WebProps<Book | null>) {
  const book = data ?? example;
  const pages = book.pages;
  const [selected, select] = useState("");
  const n = Math.max(
    0,
    pages.findIndex((p) => p.id === selected),
  );
  const page = pages[n];
  const v = page && current(page);
  const [files, setFiles] = useState<Files>({});
  const [tab, show] = useState<Tab>("原稿");
  const [mode, display] = useState<Mode>("単頁");
  const [compare, other] = useState<number>();
  const alt =
    page && compare !== undefined && page.versions[compare] && compare !== page.active
      ? compare
      : page?.active === 0
        ? 1
        : 0;
  const [inking, pen] = useState(false);
  const [modal, popup] = useState<Popup>();
  const [region, place] = useState<Rect>();
  const [index, editMark] = useState(-1);
  const [text, write] = useState("");
  const [name, rename] = useState("");
  const [sampleExit, confirmExit] = useState(false);
  const [fields, setFields] = useState<Partial<Book>>({});
  const [draft, setDraft] = useState<Partial<Page>>({});
  const [url, address] = useState("");
  const [busy, reading] = useState(false);
  const [error, tell] = useState("");
  const [dragged, drag] = useState("");
  const [savingFrom, setSavingFrom] = useState<Book | null>();
  const loading = savingFrom === data;
  const [zoom, magnify] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const base = useRef(data);
  const reload = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const urls = useRef(new Map<string, string>());
  const phase = pages.filter((p) => p.stage === 4).length;
  const left = pages.reduce((sum, p) => sum + unresolved(p).length, 0);
  const missing = pages.some((p) =>
    p.versions.some((e) => !e.url && !files[e.id] && !isExample(e)),
  );
  const bytes = JSON.stringify({ book }).length;
  const reader = tab === "読者";
  const prompt = modal === "指示" && page ? brief(book, n, reader) : "";
  const path = modal === "指示" && v && !book.demo && !v.url ? pathFor(book, v) : "";
  // WKWebView lives in a native scroll sheet. Cancelling the initial touch only
  // over the drawing surface keeps the sheet from moving under the pen.
  useEffect(() => {
    if (!inking) return;
    const pin = (e: TouchEvent) => {
      if (e.target instanceof Element && e.target.closest(".draw")) e.preventDefault();
    };
    document.addEventListener("touchstart", pin, { capture: true, passive: false });
    return () => document.removeEventListener("touchstart", pin, true);
  }, [inking]);
  useEffect(() => {
    send({ prompt, path });
  }, [send, prompt, path]);
  useEffect(() => {
    const cache = urls.current;
    return () => {
      for (const href of cache.values()) URL.revokeObjectURL(href);
    };
  }, []);
  useEffect(() => {
    const linked = new Set(data?.pages.flatMap((p) => p.versions.map((edition) => edition.id)));
    let pruned = false;
    for (const [id, href] of urls.current) {
      if (!linked.has(id)) {
        URL.revokeObjectURL(href);
        urls.current.delete(id);
        pruned = true;
      }
    }
    if (pruned) setFiles(Object.fromEntries(urls.current));
  }, [data]);
  useEffect(() => {
    if (tab !== "原稿") return;
    const box = viewport.current;
    if (box)
      box.scrollTop =
        mode === "縦読み"
          ? (box.querySelector<HTMLElement>('[aria-current="true"]')?.offsetTop ?? 0) - 10
          : 0;
    const bar = strip.current;
    const item = bar?.children.item(n);
    if (bar && item instanceof HTMLElement)
      bar.scrollLeft = item.offsetLeft - (bar.clientWidth - item.clientWidth) / 2;
  }, [n, mode, tab]);
  function close() {
    popup(undefined);
    tell("");
    place(undefined);
    editMark(-1);
    write("");
    address("");
    confirmExit(false);
    rename("");
    setDraft({});
    setFields({});
  }
  function open(which: Popup) {
    close();
    base.current = data;
    popup(which);
    pen(false);
    if (which === "作品") {
      rename(book.title);
      setFields({ folder: book.folder ?? "" });
    }
  }
  function jump(i: number, nextMode: Mode = mode) {
    const p = pages[i];
    if (!p) return;
    select(p.id);
    other(undefined);
    pen(false);
    magnify(false);
    display(nextMode === "比較" && p.versions.length < 2 ? "単頁" : nextMode);
  }
  function save(next: Book) {
    if (loading) return false;
    if (modal && base.current !== data) {
      tell("別の端末で更新されました。入力を控えて閉じ、最新の原稿を確認してください。");
      return false;
    }
    if (JSON.stringify({ book: next }).length > 16384) {
      tell("共有メモの上限です。不要なメモや別案を減らしてから保存してください。");
      return false;
    }
    if (JSON.stringify(next) !== JSON.stringify(data)) {
      setSavingFrom(data);
      send({ book: next });
    }
    close();
    return true;
  }
  function update(p: Page, patch: Partial<Page>) {
    return save({ ...book, pages: pages.map((q) => (q.id === p.id ? { ...p, ...patch } : q)) });
  }
  function move(i: number, to: number) {
    if (i === to || i < 0 || to < 0 || to >= pages.length) return;
    const reordered = pages.slice();
    reordered.splice(to, 0, ...reordered.splice(i, 1));
    if (save({ ...book, pages: reordered })) select(page.id);
  }
  function startMark(box: Rect, i = -1) {
    open("赤入れ");
    place(box);
    editMark(i);
    write(i < 0 ? "" : v.marks[i].text);
  }
  function setMarks(marks: Mark[]) {
    update(page, { versions: page.versions.map((e) => (e === v ? { ...e, marks } : e)) });
  }
  function applyMark() {
    if (!region || !text.trim()) return;
    const mark = { box: region, text: text.trim() };
    setMarks(
      index < 0
        ? [...v.marks, { id: uid(), ...mark }]
        : v.marks.map((m, i) => (i === index ? { ...m, ...mark } : m)),
    );
  }
  function adopt(i: number) {
    if (update(page, { active: i })) {
      other(page.active);
      display("単頁");
      show("原稿");
    }
  }
  function add(editions: Edition[]) {
    const version = modal === "別案";
    const start = modal === "新規" || (book.demo && !version);
    if (start && !name.trim()) {
      tell("作品名を入力してください。");
      return false;
    }
    if (version) {
      const candidate = editions[0];
      if (page.versions.some((e) => e.id === candidate.id)) {
        tell(
          "同じ画像が既にこのページにあります。再表示する場合は「画像を再読込」を使ってください。",
        );
        return false;
      }
      if (!update(page, { versions: [...page.versions, candidate] })) return false;
      other(page.versions.length);
      display("比較");
    } else {
      const added = editions.map(newPage);
      const next = start
        ? { title: name.trim(), pages: added, folder: fields.folder?.trim() }
        : { ...book, pages: [...pages, ...added] };
      if (!save(next)) return false;
      select(added[0]?.id ?? "");
      display("単頁");
    }
    show("原稿");
    pen(false);
    return true;
  }
  async function read(list: FileList | null, reattach = false) {
    const batch = Array.from(list ?? []).sort((a, b) =>
      a.name.localeCompare(b.name, "ja", { numeric: true }),
    );
    if (!batch.length || busy) return;
    reading(true);
    tell("");
    const additions = new Map<string, string>();
    try {
      const editions: Edition[] = [];
      for (const file of batch) {
        if (!/\.(?:png|jpe?g|webp|avif|gif)$/i.test(file.name) || file.size > 50 * 1024 * 1024)
          throw Error("50MB以下のPNG・JPEG・WebP・AVIF・GIFを選んでください。");
        const id = await identify(file);
        if (reattach && !pages.some((p) => p.versions.some((e) => e.id === id))) continue;
        if (!urls.current.has(id) && !additions.has(id)) {
          const href = URL.createObjectURL(file);
          additions.set(id, href);
          const img = new Image();
          img.src = href;
          try {
            await img.decode();
          } catch {
            throw Error("画像を開けません：" + file.name);
          }
        }
        editions.push({ id, name: file.name, marks: [] });
      }
      if (reattach && !editions.length)
        throw Error("一致する画像がありません。修正版は「別案を追加」で取り込んでください。");
      if (!reattach && !add(editions)) return;
      for (const [id, href] of additions) urls.current.set(id, href);
      additions.clear();
      setFiles(Object.fromEntries(urls.current));
    } catch (cause) {
      tell(cause instanceof Error ? cause.message : "読み込みに失敗しました。");
    } finally {
      for (const href of additions.values()) URL.revokeObjectURL(href);
      reading(false);
    }
  }
  function fromLinks() {
    try {
      const list = url
        .trim()
        .split(/\s+/)
        .map((raw) => {
          const src = new URL(raw);
          if (src.protocol !== "https:" || src.username || src.password || src.search || src.hash)
            throw Error();
          return {
            id: uid(),
            name: decodeURIComponent(src.pathname.split("/").pop() || src.hostname),
            url: src.href,
            marks: [],
          };
        });
      if (modal === "別案" && list.length !== 1) throw Error();
      add(list);
    } catch {
      tell(
        "認証情報、クエリ、# のない HTTPS 画像URLを指定してください。別案は1件ずつ追加できます。",
      );
    }
  }
  const trigger = (which: Popup, label: string, style = "") => (
    <button className={style} onClick={() => open(which)}>
      {label}
    </button>
  );
  const stage = (p: Page) => (
    <select
      aria-label="進捗"
      value={p.stage}
      onChange={(e) => update(p, { stage: Number(e.target.value) })}
    >
      {stages.map((label, i) => (
        <option key={label} value={i}>
          {label}
        </option>
      ))}
    </select>
  );
  const thumb = (p: Page, i: number) => (
    <button
      className="thumb"
      aria-label={number(i) + "ページを開く"}
      onClick={() => {
        jump(i, "単頁");
        show("原稿");
      }}
    >
      <Art edition={current(p)} files={files} plain />
    </button>
  );
  const markList = () =>
    v.marks.map((m, i) => (
      <div className="card row" key={m.id}>
        <button
          aria-label={m.done ? "未対応に戻す" : "対応済みにする"}
          onClick={() => setMarks(v.marks.map((a, j) => (i === j ? { ...a, done: !a.done } : a)))}
        >
          {m.done ? "✓" : i + 1}
        </button>
        <p className="grow" style={{ textDecoration: m.done ? "line-through" : "none" }}>
          {m.text}
        </p>
        <button onClick={() => startMark(m.box, i)}>編集</button>
      </div>
    ));
  const step = mode === "見開き" ? 2 : 1;
  const spread = mode === "見開き" ? (n === 0 ? 0 : 1 + 2 * Math.floor((n - 1) / 2)) : n;
  const prev = spread === 1 && step === 2 ? 0 : spread - step;
  const next = spread === 0 && step === 2 ? 1 : spread + step;
  const visible =
    mode === "縦読み" ? pages : pages.slice(spread, spread + (spread === 0 ? 1 : step));
  function studio() {
    if (!page)
      return (
        <div className="scroll stack">
          <h3>原稿を追加しましょう</h3>
          {trigger("追加", "＋ 原稿を追加", "solid")}
        </div>
      );
    return (
      <>
        <div className="tools">
          {(["単頁", "見開き", "縦読み", "比較"] as Mode[]).map((m) => (
            <button
              key={m}
              aria-pressed={m === mode && !inking}
              onClick={() => {
                if (m === "比較" && page.versions.length < 2) return open("別案");
                pen(false);
                magnify(false);
                display(m);
              }}
            >
              {m}
            </button>
          ))}
          <button
            className={inking ? "inking" : "red"}
            aria-pressed={inking}
            onClick={() => {
              display("単頁");
              pen(!inking);
            }}
          >
            ✎ 赤入れ
          </button>
        </div>
        {inking ? <div className="status">直したいコマを指かマウスで囲んでください。</div> : null}
        {mode === "比較" && page.versions[alt] ? (
          <div className="row" style={{ marginBottom: 6 }}>
            <select
              aria-label="比較する版"
              value={alt}
              onChange={(e) => other(Number(e.target.value))}
              style={{ maxWidth: "54%" }}
            >
              {page.versions.map((e, i) =>
                i !== page.active ? (
                  <option value={i} key={e.id}>
                    v{i + 1}　{e.name}
                  </option>
                ) : null,
              )}
            </select>
            <button className="solid" onClick={() => adopt(alt)}>
              v{alt + 1} を採用
            </button>
          </div>
        ) : null}
        <div
          className="viewport"
          ref={viewport}
          onDoubleClick={() => {
            if (mode === "単頁" && !inking) magnify(!zoom);
          }}
        >
          {mode === "比較" && page.versions[alt] ? (
            <div className="sheets pair compare">
              {[v, page.versions[alt]].map((e, i) => (
                <div className="leaf" key={e.id}>
                  <small>
                    {i === 0 ? "採用中" : "比較"}　v{(i === 0 ? page.active : alt) + 1}
                  </small>
                  <Art edition={e} files={files} plain />
                </div>
              ))}
            </div>
          ) : (
            <div
              className={
                "sheets" +
                (mode === "縦読み"
                  ? ""
                  : mode === "見開き" && visible.length === 2
                    ? " pair fit"
                    : mode === "単頁" && zoom
                      ? " zoom"
                      : " fit")
              }
              style={{
                flexDirection:
                  mode === "縦読み" ? "column" : mode === "見開き" ? "row-reverse" : "row",
                gap: mode === "縦読み" ? 12 : 3,
              }}
            >
              {visible.map((p) => (
                <div
                  className="leaf"
                  key={p.id}
                  aria-current={p.id === page.id}
                  onClick={() => {
                    if (mode !== "単頁") select(p.id);
                  }}
                >
                  <Art
                    key={current(p).id}
                    edition={current(p)}
                    files={files}
                    draw={inking ? startMark : undefined}
                    mark={mode === "単頁" ? (i) => startMark(v.marks[i].box, i) : undefined}
                    plain={mode !== "単頁"}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="strip" ref={strip}>
          {pages.map((p, i) => (
            <button
              key={p.id}
              aria-label={"ページ " + number(i)}
              aria-current={p.id === page.id}
              onClick={() => jump(i)}
            >
              <Art edition={current(p)} files={files} plain />
              {number(i)}
              {unresolved(p).length ? " •" : ""}
            </button>
          ))}
          {trigger("追加", "＋ 追加", "more")}
          {trigger("履歴", "版履歴 " + page.versions.length, "more")}
          {missing ? (
            <button className="more" onClick={() => reload.current?.click()}>
              画像を再読込
            </button>
          ) : null}
        </div>
        <footer>
          <button
            className="step"
            aria-label="前のページ"
            disabled={prev < 0}
            onClick={() => jump(prev)}
          >
            ‹
          </button>
          <span className="counter">
            {number(n)} / {pages.length}
          </span>
          <button
            className="step"
            aria-label="次のページ"
            disabled={next >= pages.length}
            onClick={() => jump(next)}
          >
            ›
          </button>
          <span className="grow" />
          {trigger("編集", "メモ " + unresolved(page).length)}
          {trigger("指示", "AI指示", "solid")}
        </footer>
      </>
    );
  }

  function workspace() {
    if (tab === "原稿") return studio();
    if (tab === "資料")
      return (
        <div className="scroll stack">
          <div className="row">
            <h3 className="grow">作品ノート</h3>
            {trigger("作品", "編集", "solid")}
          </div>
          {(
            [
              ["characters", "人物・衣装・口調"],
              ["world", "世界観・時系列"],
              ["clues", "伏線・回収予定"],
            ] as const
          ).map(([k, t]) => (
            <section className="card stack" key={k}>
              <h4>{t}</h4>
              <p>{book[k] || "未記入"}</p>
            </section>
          ))}
          <small>人物・世界観・伏線は修正指示に含めます。読者用の指示には含めません。</small>
          <small>共有データ　{bytes.toLocaleString()} / 16,384 文字</small>
        </div>
      );
    if (reader)
      return (
        <div className="scroll stack">
          <h3>初見の読み合わせ</h3>
          <p>
            指定したページまでの原稿だけを読むようにAIへの指示を作ります。未読のスレッドで使い、反応や疑問を記録しましょう。
          </p>
          {pages.map((p, i) => (
            <div className={"card stack" + (i === n ? " chosen" : "")} key={p.id}>
              <div className="row">
                {thumb(p, i)}
                <div className="grow stack">
                  <b>P.{number(i)} まで</b>
                  <p>{p.reaction || "感想・疑問は未記入"}</p>
                </div>
              </div>
              <div className="actions">
                <button
                  onClick={() => {
                    jump(i);
                    open("編集");
                  }}
                >
                  感想を記録
                </button>
                <button
                  className="solid"
                  onClick={() => {
                    jump(i);
                    open("指示");
                  }}
                >
                  ここまで読む
                </button>
              </div>
            </div>
          ))}
        </div>
      );
    const storyboard = tab === "ネーム";
    return (
      <div className="scroll stack">
        <div className="row">
          <h3 className="grow">{storyboard ? "ページ順・進捗" : "セリフ一覧"}</h3>
          {trigger("追加", "＋ ページ追加")}
        </div>
        {storyboard ? (
          <small>
            完成 {phase} / {pages.length}　未対応の赤入れ {left} 件
          </small>
        ) : null}
        {pages.map((p, i) => (
          <div
            className={"card stack" + (n === i ? " chosen" : "")}
            key={p.id}
            draggable={storyboard}
            onDragStart={() => drag(p.id)}
            onDragEnd={() => drag("")}
            onDragOver={(e) => {
              if (dragged) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragged)
                move(
                  pages.findIndex((p) => p.id === dragged),
                  i,
                );
              drag("");
            }}
          >
            <div className="row">
              {thumb(p, i)}
              <div className="grow stack">
                <div className="row">
                  <b className="grow">P.{number(i)}</b>
                  {storyboard ? stage(p) : null}
                </div>
                <p>{storyboard ? p.plan || current(p).name : p.lines || "セリフなし"}</p>
              </div>
            </div>
            <div className="row">
              {storyboard ? (
                <>
                  <button
                    aria-label={number(i) + "を前へ"}
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    ↑
                  </button>
                  <button
                    aria-label={number(i) + "を後へ"}
                    disabled={i === pages.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    ↓
                  </button>
                  <span className="tag">
                    {unresolved(p).length ? "赤入れ " + unresolved(p).length : ""}
                  </span>
                </>
              ) : null}
              <div className="grow" />
              <button
                onClick={() => {
                  jump(i);
                  open("編集");
                }}
              >
                編集
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }
  function dialog() {
    if (!modal) return null;
    const start = modal === "新規" || (modal === "追加" && book.demo);
    const addVersion = modal === "別案";
    const pageName = "P." + number(n);
    if (start || modal === "追加" || addVersion)
      return (
        <Note
          title={
            start ? "自分の作品を始める" : addVersion ? pageName + " に別案を追加" : "原稿を追加"
          }
          close={close}
        >
          {start ? (
            <>
              <Entry label="作品名" value={name} change={rename} placeholder="タイトル・話数" />
              <Entry
                label="PC側の原稿フォルダ（任意）"
                value={fields.folder}
                change={(folder) => setFields({ folder })}
                placeholder="例　原稿/第1話"
              />
              <label className="row">
                <input
                  type="checkbox"
                  style={{ width: 18, height: 18 }}
                  checked={sampleExit}
                  onChange={(e) => confirmExit(e.target.checked)}
                />
                見本とその編集内容を置き換える
              </label>
            </>
          ) : null}
          <p className="small">
            {addVersion
              ? "採用中の原稿を残し、新しい画像と比較します。"
              : "画像はファイル名の数字順に並べます。"}{" "}
            端末の画像本体は送信しません。ファイル名とメモは共有されます。開き直したら同じ画像をまとめて再選択してください。
          </p>
          <label>
            端末の画像
            <input
              aria-label="原稿画像"
              type="file"
              multiple={!addVersion}
              accept=".png,.jpg,.jpeg,.gif,.webp,.avif"
              disabled={busy || (start && (!name.trim() || !sampleExit))}
              onChange={(e) => {
                void read(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <Entry
            label={addVersion ? "または、別案の画像URL" : "または、画像URL（1行に1枚）"}
            rows={addVersion ? 1 : 2}
            value={url}
            change={address}
            placeholder="https://…/01.png"
          />
          <small>
            URLはプロジェクトに共有され、画像を表示する端末から取得します。変更のない版ごとのURLを使ってください。
          </small>
          <button
            className="solid"
            disabled={busy || !url.trim() || (start && (!sampleExit || !name.trim()))}
            onClick={fromLinks}
          >
            URLを追加
          </button>
        </Note>
      );
    if (modal === "作品")
      return (
        <Note title="作品ノート" close={close}>
          <Entry label="作品名" value={name} change={rename} />
          <Entry
            label="PC側の原稿フォルダ（プロジェクト相対）"
            value={fields.folder}
            change={(folder) => setFields({ ...fields, folder })}
            placeholder="例　原稿/第1話"
          />
          {(
            [
              ["characters", "人物・衣装・口調"],
              ["world", "世界観・時系列"],
              ["clues", "伏線・回収予定"],
            ] as const
          ).map(([k, t]) => (
            <Entry
              key={k}
              label={t}
              rows={3}
              value={fields[k] ?? book[k]}
              change={(value) => setFields({ ...fields, [k]: value })}
            />
          ))}
          <button
            className="solid"
            disabled={!name.trim()}
            onClick={() => save({ ...book, ...fields, title: name.trim() })}
          >
            作品を保存
          </button>
        </Note>
      );
    if (!page) return null;
    if (modal === "履歴")
      return (
        <Note title={pageName + "　版履歴"} close={close}>
          {page.versions.map((e, i) => (
            <div key={e.id} className="row card">
              <div className="thumb">
                <Art edition={e} files={files} plain />
              </div>
              <div className="grow">
                <b>
                  v{i + 1}　{e.name}
                </b>
                <p className="small">赤入れ {e.marks.length}件</p>
                {i === page.active ? (
                  <b className="tag">採用中</b>
                ) : (
                  <div className="row">
                    <button
                      onClick={() => {
                        other(i);
                        display("比較");
                        close();
                      }}
                    >
                      比較
                    </button>
                    <button onClick={() => adopt(i)}>採用</button>
                    <button
                      aria-label={"v" + (i + 1) + "を削除"}
                      onClick={() => {
                        open("削除");
                        editMark(i);
                      }}
                    >
                      削除
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {trigger("別案", "＋ 別案を追加", "solid")}
          <small>
            採用を変えても元の画像ファイルは変更しません。赤入れはそれぞれの版に残ります。
          </small>
        </Note>
      );
    if (modal === "赤入れ" && region)
      return (
        <Note title={pageName + "　v" + (page.active + 1) + " の赤入れ"} close={close}>
          <div style={{ width: 116, margin: "auto" }}>
            <div className="art">
              <Art edition={v} files={files} plain />
              <Area box={region} />
            </div>
          </div>
          <Entry
            label="修正内容"
            rows={3}
            value={text}
            change={write}
            placeholder="例　このコマの表情をもっと驚いた感じに"
          />
          <div className="actions">
            {index >= 0 ? (
              <button
                className="red"
                onClick={() => setMarks(v.marks.filter((_, i) => index !== i))}
              >
                削除
              </button>
            ) : null}
            <button className="solid" disabled={!text.trim()} onClick={applyMark}>
              赤入れを保存
            </button>
          </div>
        </Note>
      );
    if (modal === "編集")
      return (
        <Note title={pageName + "　" + (reader ? "読後メモ" : "ページメモ")} close={close}>
          {reader ? (
            <Entry
              label="伝わったこと・疑問・次を読みたくなる理由"
              rows={6}
              value={draft.reaction ?? page.reaction}
              change={(reaction) => setDraft({ reaction })}
            />
          ) : (
            <>
              <Entry
                label="ネーム・構図"
                rows={2}
                value={draft.plan ?? page.plan}
                change={(plan) => setDraft({ ...draft, plan })}
              />
              <Entry
                label="セリフ"
                rows={4}
                value={draft.lines ?? page.lines}
                change={(lines) => setDraft({ ...draft, lines })}
              />
            </>
          )}
          <button className="solid" onClick={() => update(page, draft)}>
            メモを保存
          </button>
          {!reader && Object.keys(draft).length === 0 ? (
            <>
              <div className="row">
                {stage(page)}
                {trigger("履歴", "版履歴")}
                {trigger("削除", "ページを削除", "flat")}
              </div>
              {v.marks.length ? (
                <>
                  <h4>v{page.active + 1} の赤入れ</h4>
                  {markList()}
                </>
              ) : null}
            </>
          ) : null}
        </Note>
      );
    if (modal === "削除")
      return (
        <Note
          title={pageName + (index < 0 ? " を削除" : " の v" + (index + 1) + " を削除")}
          close={close}
        >
          <p>
            {index < 0 ? "ページと全版のメモ" : "別案とその赤入れ"}
            を共有データから削除します。元の画像は残ります。
          </p>
          <button
            className="red"
            onClick={() => {
              if (index >= 0) {
                if (
                  update(page, {
                    versions: page.versions.filter((_, i) => i !== index),
                    active: page.active - (index < page.active ? 1 : 0),
                  })
                )
                  display("単頁");
              } else if (save({ ...book, pages: pages.filter((p) => p !== page) })) {
                select((pages[n + 1] ?? pages[n - 1])?.id ?? "");
                display("単頁");
              }
            }}
          >
            削除する
          </button>
        </Note>
      );
    if (modal === "指示")
      return (
        <Note title={reader ? "初見読者への指示" : pageName + "　修正指示"} close={close}>
          <p className="card" style={{ whiteSpace: "pre-wrap", userSelect: "text" }}>
            {prompt}
          </p>
          <p>
            下の「AIへの指示をコピー」を押し、{reader ? "新しいスレッド" : "会話の入力欄"}
            に貼り付けてください。PC側に同じ原稿がない場合は画像を添付してください。
          </p>
        </Note>
      );
  }
  return (
    <main>
      <style>{css}</style>
      <header>
        <span className="emblem">漫</span>
        <button aria-label="作品設定" className="title" onClick={() => open("作品")}>
          {book.title}
        </button>
        {book.demo ? (
          trigger("新規", "見本 → 新規", "red")
        ) : missing ? (
          <button className="red" onClick={() => reload.current?.click()}>
            画像を再読込
          </button>
        ) : (
          <span className="small">
            完成 {phase}/{pages.length}
          </span>
        )}
        <input
          hidden
          style={{ display: "none" }}
          type="file"
          aria-label="同じ画像を再選択"
          ref={reload}
          accept=".png,.jpg,.jpeg,.gif,.webp,.avif"
          multiple
          onChange={(e) => {
            void read(e.target.files, true);
            e.target.value = "";
          }}
        />
      </header>
      <div className="progress">
        {pages.map((p, i) => (
          <i key={p.id} className={n === i ? "active" : p.stage === 4 ? "finished" : ""} />
        ))}
      </div>
      <nav className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              show(t);
              pen(false);
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      {workspace()}
      {dialog()}
      {busy || loading || error ? (
        <div role="status" className="status alert row">
          <p className="grow">{error || (busy ? "読込中…" : "保存中…")}</p>
          {error ? <button onClick={() => tell("")}>OK</button> : null}
        </div>
      ) : null}
    </main>
  );
}
