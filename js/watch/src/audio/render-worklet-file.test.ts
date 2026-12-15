import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin, ResolvedConfig, UserConfig } from "vite";

const WORKLET = resolve(import.meta.dir, "render-worklet.ts");
// The package's real build config. Loaded by path: it sits outside tsc's rootDir (src/).
const viteConfig = (await import(resolve(import.meta.dir, "../../vite.config.ts"))).default as UserConfig;

type Hook = (this: unknown, ...args: unknown[]) => unknown;
const call = (hook: unknown, ctx: unknown, ...args: unknown[]) =>
	(typeof hook === "function" ? hook : (hook as { handler: Hook }).handler).call(ctx, ...args);

/** What the package's own worklet plugin makes of the render worklet on `vite build`: the code it
 *  inlines as the blob URL, and the files it writes beside the bundle. */
async function buildWorklet(): Promise<{ inlined: string; emitted: { fileName: string; source: string }[] }> {
	const plugin = (viteConfig.plugins ?? [])
		.flat()
		.find((p) => (p as Plugin | undefined)?.name === "worklet-inline") as Plugin | undefined;
	if (!plugin) throw new Error("vite.config.ts has no worklet-inline plugin");
	call(plugin.configResolved, undefined, { command: "build" } as ResolvedConfig);
	const emitted: { fileName: string; source: string }[] = [];
	const ctx = {
		addWatchFile() {},
		emitFile(file: { fileName: string; source: string }) {
			emitted.push(file);
			return file.fileName;
		},
	};
	const module = (await call(plugin.load, ctx, `${WORKLET}?worklet`)) as string;
	const literal = /^const code = (.*);$/m.exec(module)?.[1];
	if (!literal) throw new Error(`no inlined code in:\n${module.slice(0, 200)}`);
	return { inlined: JSON.parse(literal) as string, emitted };
}

test("the shipped render-worklet.js is byte for byte the worklet inlined as the blob URL", async () => {
	const { inlined, emitted } = await buildWorklet();
	expect(emitted.map((f) => f.fileName)).toEqual(["audio/render-worklet.js"]);
	expect(Buffer.from(emitted[0]?.source ?? "").equals(Buffer.from(inlined))).toBe(true);
	// Self-contained: a worklet module loaded on its own can import nothing.
	expect(inlined).not.toMatch(/^\s*import\s/m);
	expect(inlined).toContain('registerProcessor("render"');
});

test("the package exports the shipped file as render-worklet.js", () => {
	const pkg = JSON.parse(readFileSync(resolve(import.meta.dir, "../../package.json"), "utf8"));
	// common/package.ts rewrites ./src/audio/render-worklet.ts to ./audio/render-worklet.js on publish.
	expect(pkg.exports["./render-worklet.js"]).toBe("./src/audio/render-worklet.ts");
});
