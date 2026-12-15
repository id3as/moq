// Compiled and inlined as a blob URL via vite-plugin-worklet.
import RenderWorklet from "./render-worklet.ts?worklet";

let override: string | undefined;

/**
 * Load the audio render worklet from `url` instead of the blob URL built in memory.
 *
 * A page whose Content-Security-Policy has no `blob:` in `script-src` cannot load the default, so
 * it serves the shipped `render-worklet.js` itself (for example from its own origin) and passes
 * that address here, before any player starts. If the file can't be loaded, audio fails the same
 * way it does today; there is no fallback to the blob URL. Pass `undefined` to go back to the default.
 */
export function setRenderWorkletUrl(url: string | URL | undefined): void {
	override = url === undefined ? undefined : url.toString();
}

/** The address the audio decoder loads the render worklet from. */
export function renderWorkletUrl(): string {
	return override ?? RenderWorklet;
}
