import { build as compile } from "esbuild";
import type { Plugin } from "vite";

const SUFFIX = "?worklet";

/**
 * A Vite plugin that compiles AudioWorklet files and inlines them as blob URLs.
 *
 * Usage: import workletUrl from "./my-worklet.ts?worklet"
 *
 * The worklet file is compiled to JS with all dependencies bundled via esbuild,
 * then inlined as a string. At runtime, a blob URL is created and exported.
 * Pass the URL to audioWorklet.addModule().
 *
 * `options.emit` maps a worklet's source path (absolute) to a file name: on `vite build`, the same
 * compiled code is also written to that file in the output, so a page whose Content-Security-Policy
 * blocks `blob:` scripts can serve it from its own origin instead.
 */
export function workletInline(alias?: Record<string, string>, options?: { emit?: Record<string, string> }): Plugin {
	let build = false;

	return {
		name: "worklet-inline",
		enforce: "pre",

		configResolved(config) {
			build = config.command === "build";
		},

		async resolveId(source, importer) {
			if (!source.endsWith(SUFFIX)) return;

			const cleanSource = source.slice(0, -SUFFIX.length);
			const resolved = await this.resolve(cleanSource, importer, { skipSelf: true });
			if (!resolved) return;

			return { id: resolved.id + SUFFIX, moduleSideEffects: false };
		},

		async load(id) {
			if (!id.endsWith(SUFFIX)) return;

			const filePath = id.slice(0, -SUFFIX.length);

			if (this.addWatchFile) {
				this.addWatchFile(filePath);
			}

			const result = await compile({
				entryPoints: [filePath],
				bundle: true,
				write: false,
				format: "esm",
				target: "esnext",
				alias: alias,
			});

			const compiled = result.outputFiles[0].text;

			const fileName = options?.emit?.[filePath];
			if (fileName && build) {
				this.emitFile({ type: "asset", fileName, source: compiled });
			}

			return [
				`const code = ${JSON.stringify(compiled)};`,
				`const blob = new Blob([code], { type: "application/javascript" });`,
				`export default URL.createObjectURL(blob);`,
			].join("\n");
		},
	};
}
