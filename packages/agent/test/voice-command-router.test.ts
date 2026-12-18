import assert from "node:assert/strict";
import testCase from "node:test";
import { parseVoiceCommand } from "../src/voice-command-router.js";

testCase("parses allowlisted settings commands", () => {
  assert.deepEqual(parseVoiceCommand("open Wi-Fi settings"), { kind: "open_settings", destination: "wifi" });
  assert.deepEqual(parseVoiceCommand("go to settings"), { kind: "open_settings", destination: "general" });
});

testCase("parses only known app shortcuts", () => {
  assert.deepEqual(parseVoiceCommand("launch WhatsApp"), { kind: "open_app", appId: "com.whatsapp", label: "WhatsApp" });
  assert.equal(parseVoiceCommand("launch banking app").kind, "not_a_command");
});

testCase("phone and message commands retain exact user-provided target and require OS composer", () => {
  assert.deepEqual(parseVoiceCommand("call +234 801 234 5678"), { kind: "dial_number", phoneNumber: "+234 801 234 5678" });
  assert.deepEqual(parseVoiceCommand("text +2348012345678 saying Hello there"), { kind: "compose_message", phoneNumber: "+2348012345678", message: "Hello there" });
});

testCase("screen share intents require a stated purpose", () => {
  assert.deepEqual(parseVoiceCommand("share my screen so you can help with this error"), { kind: "start_screen_share", purpose: "this error" });
  assert.equal(parseVoiceCommand("stop screen sharing").kind, "stop_screen_share");
});

testCase("ambiguous contact commands ask for an exact target", () => {
  assert.equal(parseVoiceCommand("call Mom").kind, "needs_clarification");
});
