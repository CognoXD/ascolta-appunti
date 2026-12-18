// App-wide state: the current settings and the voice manager built from them.
import type { Settings } from "../model/types";
import { makeEngine, VoiceManager } from "../speech/manager";
import { DEFAULT_SETTINGS } from "../speech/voices";
import { getSettings, putSettings } from "../store/db";

export const state = {
  settings: DEFAULT_SETTINGS,
  voice: new VoiceManager(DEFAULT_SETTINGS, makeEngine),
};

export async function initState(): Promise<void> {
  state.settings = await getSettings();
  state.voice.setSettings(state.settings);
}

export async function updateSettings(next: Settings): Promise<void> {
  state.settings = next;
  await putSettings(next);
  state.voice.setSettings(next);
}
