import { useRouter } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";
import { MaskEditor, type MaskApi } from "@/client/components/MaskEditor";
import { AiSetup } from "@/client/components/Studio";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/client/components/ui/tabs";
import { errorMessage } from "@/client/lib/jobs";
import { saveComposite, startEdit, startMaskEdit } from "@/serverFunctions/edits";

const RATIOS = ["1:1", "4:5", "3:4", "9:16", "16:9"] as const;
type Ratio = (typeof RATIOS)[number];
const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];

interface Image {
  id: string;
  name: string;
  width: number;
  height: number;
  source: string;
}

/** The size an image becomes when reframed to a ratio, keeping all of it. */
function ratioSize(width: number, height: number, ratio: Ratio): [number, number] {
  const [a, b] = ratio.split(":").map(Number) as [number, number];
  return a / b > width / height ? [Math.round((height * a) / b), height] : [width, Math.round((width * b) / a)];
}

/** Background, erase and fill, upscale and expand for one image. */
export function ImageTools({
  image,
  aiReady,
  backgrounds,
}: {
  image: Image;
  aiReady: boolean;
  backgrounds: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function run(key: string, work: () => Promise<unknown>) {
    setError(null);
    setPending(key);
    try {
      await work();
      await router.invalidate();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(null);
    }
  }

  const isCutout = image.source === "remove_bg";
  const ai = (content: ReactNode) => (aiReady ? content : <AiSetup />);

  return (
    <Tabs defaultValue="background" className="space-y-4">
      <TabsList>
        <TabsTrigger value="background">Background</TabsTrigger>
        <TabsTrigger value="mask">Erase & fill</TabsTrigger>
        <TabsTrigger value="upscale">Upscale</TabsTrigger>
        <TabsTrigger value="expand">Expand</TabsTrigger>
      </TabsList>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <TabsContent value="background" className="space-y-4">
        {isCutout ? (
          <BackgroundOptions image={image} backgrounds={backgrounds} aiReady={aiReady} run={run} pending={pending} />
        ) : (
          ai(
            <Button
              data-testid="remove-background"
              pending={pending === "remove_bg"}
              onClick={() => run("remove_bg", () => startEdit({ data: { tool: "remove_bg", imageId: image.id } }))}
            >
              Remove background
            </Button>,
          )
        )}
      </TabsContent>

      <TabsContent value="mask">
        {ai(<MaskTools image={image} run={run} pending={pending} />)}
      </TabsContent>

      <TabsContent value="upscale">{ai(<UpscaleTool image={image} run={run} pending={pending} />)}</TabsContent>

      <TabsContent value="expand">{ai(<ExpandTool image={image} run={run} pending={pending} />)}</TabsContent>
    </Tabs>
  );
}

type Run = (key: string, work: () => Promise<unknown>) => Promise<void>;

function BackgroundOptions({
  image,
  backgrounds,
  aiReady,
  run,
  pending,
}: {
  image: Image;
  backgrounds: { id: string; name: string }[];
  aiReady: boolean;
  run: Run;
  pending: string | null;
}) {
  const [color, setColor] = useState("#f2efe9");
  const [scene, setScene] = useState("");
  const [backgroundId, setBackgroundId] = useState(backgrounds[0]?.id ?? "");
  const [sceneError, setSceneError] = useState(false);

  return (
    <div className="divide-y divide-border rounded-xl border border-border bg-card">
      <Row label="White">
        <Button
          variant="outline"
          data-testid="background-white"
          pending={pending === "white"}
          onClick={() => run("white", () => startEdit({ data: { tool: "bg_color", imageId: image.id, color: "#ffffff" } }))}
        >
          Put on white
        </Button>
      </Row>
      <Row label="Colour">
        <input
          type="color"
          aria-label="Background colour"
          value={color}
          data-testid="background-color"
          className="h-8 w-12 cursor-pointer rounded-md border border-border bg-transparent"
          onChange={(event) => setColor(event.target.value)}
        />
        <Button
          variant="outline"
          data-testid="background-color-apply"
          pending={pending === "color"}
          onClick={() => run("color", () => startEdit({ data: { tool: "bg_color", imageId: image.id, color } }))}
        >
          Apply colour
        </Button>
      </Row>
      <Row label="Library image">
        {backgrounds.length === 0 ? (
          <p className="text-sm text-muted-foreground">Upload another image to use it here.</p>
        ) : (
          <>
            <NativeSelect
              aria-label="Background image"
              data-testid="background-image"
              value={backgroundId}
              onChange={(event) => setBackgroundId(event.target.value)}
            >
              {backgrounds.map((b) => (
                <NativeSelectOption key={b.id} value={b.id}>
                  {b.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              variant="outline"
              data-testid="background-image-apply"
              pending={pending === "image"}
              onClick={() =>
                run("image", async () => {
                  const blob = await composite(`/files/${backgroundId}`, `/files/${image.id}`, image.width, image.height);
                  const form = new FormData();
                  form.set("file", blob, "composite.png");
                  form.set("imageId", image.id);
                  form.set("backgroundId", backgroundId);
                  await saveComposite({ data: form });
                })
              }
            >
              Place on image
            </Button>
          </>
        )}
      </Row>
      <Row label="Generated scene">
        {aiReady ? (
          <form
            className="flex w-full flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!scene.trim()) return setSceneError(true);
              setSceneError(false);
              void run("scene", () => startEdit({ data: { tool: "bg_scene", imageId: image.id, prompt: scene.trim() } }));
            }}
          >
            <Input
              aria-label="Describe the scene"
              placeholder="On a marble counter in soft daylight"
              data-testid="background-scene"
              value={scene}
              maxLength={500}
              aria-invalid={sceneError || undefined}
              className="min-w-0 flex-1"
              onChange={(event) => setScene(event.target.value)}
            />
            <Button type="submit" variant="outline" data-testid="background-scene-apply" pending={pending === "scene"}>
              Generate
            </Button>
          </form>
        ) : (
          <AiSetup />
        )}
      </Row>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="w-32 shrink-0 text-sm font-medium">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** The cutout drawn over the background image, which is scaled to cover the cutout's frame. */
async function composite(backgroundSrc: string, cutoutSrc: string, width: number, height: number): Promise<Blob> {
  const [background, cutout] = await Promise.all([load(backgroundSrc), load(cutoutSrc)]);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(width / background.naturalWidth, height / background.naturalHeight);
  const w = background.naturalWidth * scale, h = background.naturalHeight * scale;
  ctx.drawImage(background, (width - w) / 2, (height - h) / 2, w, h);
  ctx.drawImage(cutout, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image couldn't be made"))), "image/png"),
  );
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("An image couldn't be loaded"));
    img.src = src;
  });
}

function MaskTools({ image, run, pending }: { image: Image; run: Run; pending: string | null }) {
  const mask = useRef<MaskApi | null>(null);
  const [prompt, setPrompt] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(tool: "erase" | "fill") {
    const blob = await mask.current?.toMask();
    if (!blob) return setProblem("Paint over the area to change first.");
    if (tool === "fill" && !prompt.trim()) return setProblem("Describe what should appear there.");
    setProblem(null);
    const form = new FormData();
    form.set("mask", blob, "mask.png");
    form.set("tool", tool);
    form.set("imageId", image.id);
    if (tool === "fill") form.set("prompt", prompt.trim());
    await run(tool, () => startMaskEdit({ data: form }));
  }

  return (
    <div className="space-y-4">
      <MaskEditor src={`/files/${image.id}`} width={image.width} height={image.height} apiRef={mask} />
      <div className="flex flex-wrap items-center gap-2">
        <Button data-testid="erase" variant="outline" pending={pending === "erase"} onClick={() => void submit("erase")}>
          Erase
        </Button>
        <span className="text-sm text-muted-foreground">or</span>
        <Input
          aria-label="What should appear there"
          placeholder="A sprig of rosemary"
          data-testid="fill-prompt"
          value={prompt}
          maxLength={500}
          className="min-w-0 flex-1"
          onChange={(event) => setPrompt(event.target.value)}
        />
        <Button data-testid="fill" pending={pending === "fill"} onClick={() => void submit("fill")}>
          Fill
        </Button>
      </div>
      {problem ? (
        <p data-testid="mask-error" role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function Choice({ name, value, checked, onChange, children }: { name: string; value: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <Label className="flex items-center gap-2 font-normal">
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="accent-primary" />
      {children}
    </Label>
  );
}

function UpscaleTool({ image, run, pending }: { image: Image; run: Run; pending: string | null }) {
  const [factor, setFactor] = useState<2 | 4>(2);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <fieldset className="flex items-center gap-4">
        <legend className="sr-only">Factor</legend>
        {([2, 4] as const).map((f) => (
          <Choice key={f} name="factor" value={String(f)} checked={factor === f} onChange={() => setFactor(f)}>
            {f}×
          </Choice>
        ))}
      </fieldset>
      <p className="text-sm text-muted-foreground">
        <span data-testid="upscale-size" className="text-foreground tabular-nums">
          {image.width * factor} × {image.height * factor}
        </span>{" "}
        px
      </p>
      <Button
        data-testid="upscale"
        pending={pending === "upscale"}
        onClick={() => run("upscale", () => startEdit({ data: { tool: "upscale", imageId: image.id, factor } }))}
      >
        Upscale
      </Button>
    </div>
  );
}

function ExpandTool({ image, run, pending }: { image: Image; run: Run; pending: string | null }) {
  const [mode, setMode] = useState<"ratio" | "padding">("ratio");
  const [ratio, setRatio] = useState<Ratio>("1:1");
  const [sides, setSides] = useState<Record<Side, boolean>>({ top: false, right: false, bottom: false, left: false });
  const [amount, setAmount] = useState(Math.round(Math.min(image.width, image.height) / 4));
  const [prompt, setPrompt] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const padding = Object.fromEntries(SIDES.map((s) => [s, sides[s] ? amount : 0])) as Record<Side, number>;
  const [w, h] =
    mode === "ratio"
      ? ratioSize(image.width, image.height, ratio)
      : [image.width + padding.left + padding.right, image.height + padding.top + padding.bottom];

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === "padding" && (!SIDES.some((s) => sides[s]) || amount < 1)) {
          return setProblem("Pick at least one side and a padding size.");
        }
        setProblem(null);
        const extra = prompt.trim() ? { prompt: prompt.trim() } : {};
        void run("expand", () =>
          startEdit({
            data:
              mode === "ratio"
                ? { tool: "expand", imageId: image.id, ratio, ...extra }
                : { tool: "expand", imageId: image.id, padding, ...extra },
          }),
        );
      }}
    >
      <fieldset className="flex items-center gap-4">
        <legend className="sr-only">Reframe by</legend>
        <Choice name="mode" value="ratio" checked={mode === "ratio"} onChange={() => setMode("ratio")}>
          Aspect ratio
        </Choice>
        <Choice name="mode" value="padding" checked={mode === "padding"} onChange={() => setMode("padding")}>
          Padding
        </Choice>
      </fieldset>
      {mode === "ratio" ? (
        <NativeSelect
          aria-label="Aspect ratio"
          data-testid="expand-ratio"
          value={ratio}
          onChange={(event) => setRatio(event.target.value as Ratio)}
        >
          {RATIOS.map((r) => (
            <NativeSelectOption key={r} value={r}>
              {r}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          {SIDES.map((side) => (
            <Label key={side} className="flex items-center gap-2 font-normal capitalize">
              <input
                type="checkbox"
                className="accent-primary"
                checked={sides[side]}
                onChange={(event) => setSides({ ...sides, [side]: event.target.checked })}
              />
              {side}
            </Label>
          ))}
          <Label className="flex items-center gap-2 font-normal">
            <Input
              type="number"
              min={1}
              max={2048}
              aria-label="Padding"
              data-testid="expand-padding"
              value={amount}
              className="w-24"
              onChange={(event) => setAmount(Math.max(0, Math.min(2048, Number(event.target.value) || 0)))}
            />
            px
          </Label>
        </div>
      )}
      <Input
        aria-label="What the new area shows"
        placeholder="Optional: what the new area shows"
        data-testid="expand-prompt"
        value={prompt}
        maxLength={500}
        onChange={(event) => setPrompt(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" data-testid="expand" pending={pending === "expand"}>
          Expand
        </Button>
        <p className="text-sm text-muted-foreground tabular-nums">
          {w} × {h} px
        </p>
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
