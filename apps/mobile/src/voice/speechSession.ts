export type SpeechSessionOwner = "assistant" | "device" | null;

let owner: SpeechSessionOwner = null;

export function setSpeechSessionOwner(next: Exclude<SpeechSessionOwner, null>): void {
  owner = next;
}

export function getSpeechSessionOwner(): SpeechSessionOwner {
  return owner;
}

export function clearSpeechSessionOwner(expected?: Exclude<SpeechSessionOwner, null>): void {
  if (expected && owner !== expected) return;
  owner = null;
}
