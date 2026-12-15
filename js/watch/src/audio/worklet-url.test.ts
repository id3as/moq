import { afterEach, expect, mock, test } from "bun:test";
import type * as Catalog from "@moq/hang/catalog";
import { Signal } from "@moq/signals";

// Bun does not run Vite's worklet loader: stand in for the blob URL it builds.
mock.module("./render-worklet.ts?worklet", () => ({ default: "blob:render-default" }));

const { Decoder } = await import("./decoder");
const { setRenderWorkletUrl } = await import("../index");
const { Sync } = await import("../sync");
type Source = import("./source").Source;

// An AudioContext whose worklet records the address it is asked to load and never finishes, so
// the decoder stops right there.
const loaded: string[] = [];
class FakeAudioContext extends EventTarget {
	state = "running";
	audioWorklet = {
		addModule: (url: string) => {
			loaded.push(url);
			return new Promise<void>(() => {});
		},
	};
	resume() {
		return Promise.resolve();
	}
	close() {
		return Promise.resolve();
	}
}

const config = {
	codec: "opus",
	container: { kind: "legacy" },
	sampleRate: 48000,
	numberOfChannels: 2,
} as Catalog.AudioConfig;

/** The address a new decoder loads its render worklet from. */
async function workletLoadedBy(): Promise<string | undefined> {
	const before = loaded.length;
	const original = globalThis.AudioContext;
	globalThis.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
	const sync = new Sync();
	const source = {
		in: { broadcast: new Signal(undefined) },
		out: { config: new Signal(config), jitter: new Signal(undefined), track: new Signal(undefined) },
	} as unknown as Source;
	const decoder = new Decoder({ source, sync });
	try {
		for (let i = 0; i < 20 && loaded.length === before; i++) await Promise.resolve();
		return loaded[before];
	} finally {
		decoder.close();
		sync.close();
		globalThis.AudioContext = original;
	}
}

afterEach(() => setRenderWorkletUrl(undefined));

test("unset, the decoder loads the render worklet from the in-memory blob URL", async () => {
	expect(await workletLoadedBy()).toBe("blob:render-default");
});

test("setRenderWorkletUrl points the decoder at that address instead", async () => {
	setRenderWorkletUrl("/g/cap/dashboard/commentary/assets/render-worklet-Ab_12-x.js");
	expect(await workletLoadedBy()).toBe("/g/cap/dashboard/commentary/assets/render-worklet-Ab_12-x.js");

	setRenderWorkletUrl(new URL("https://example.test/render-worklet.js"));
	expect(await workletLoadedBy()).toBe("https://example.test/render-worklet.js");
});

test("clearing the override goes back to the blob URL", async () => {
	setRenderWorkletUrl("/render-worklet.js");
	setRenderWorkletUrl(undefined);
	expect(await workletLoadedBy()).toBe("blob:render-default");
});
