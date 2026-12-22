import test from "node:test";
import assert from "node:assert/strict";
import { classifyOfflineCommand } from "./offlineCommandRouter.ts";

test("routes a call command locally and normalizes the phone number", () => {
  assert.deepEqual(classifyOfflineCommand("Call +234 801-234-5678"), { type: "call", number: "+2348012345678" });
});
test("routes SMS drafting locally without sending it", () => {
  assert.deepEqual(classifyOfflineCommand("text 08012345678 saying I am on my way"), { type: "compose_sms", number: "08012345678", message: "I am on my way" });
});
test("recognizes local settings and time commands", () => {
  assert.deepEqual(classifyOfflineCommand("open settings"), { type: "open_settings" });
  assert.equal(classifyOfflineCommand("what time is it")?.type, "tell_time");
});
test("does not misroute advanced prompts to the local command engine", () => {
  assert.equal(classifyOfflineCommand("research the best phones under 200000 naira"), null);
  assert.equal(classifyOfflineCommand("write a business plan"), null);
});
test("rejects malformed phone numbers", () => {
  assert.equal(classifyOfflineCommand("call 123"), null);
});

test("evaluates arithmetic locally without eval", async () => {
  const { evaluateOfflineExpression } = await import("./offlineCommandRouter.ts");
  assert.equal(evaluateOfflineExpression("2 + 3 * (4 - 1)"), 11);
  assert.equal(evaluateOfflineExpression("-8 / 2"), -4);
  assert.throws(() => evaluateOfflineExpression("5 / 0"), /zero/);
  assert.throws(() => evaluateOfflineExpression("2 ** 10"), /only numbers/);
});
test("classifies calculator requests as local commands", () => {
  assert.deepEqual(classifyOfflineCommand("calculate 12 * (3 + 2)"), { type: "calculate", expression: "12 * (3 + 2)" });
});

test("recognizes contact call commands without requiring a network", () => {
  assert.deepEqual(classifyOfflineCommand("call Mum"), { type: "call_contact", name: "Mum" });
  assert.deepEqual(classifyOfflineCommand("dial my Dad"), { type: "call_contact", name: "Dad" });
});

test("parses offline timers without network access", () => {
  assert.deepEqual(classifyOfflineCommand("set a timer for 5 minutes"), { type: "timer", seconds: 300, label: "5 minutes" });
  assert.deepEqual(classifyOfflineCommand("timer 30 seconds"), { type: "timer", seconds: 30, label: "30 seconds" });
  assert.equal(classifyOfflineCommand("timer 999 hours"), null);
});

test("routes SMS to a saved contact and local note commands offline", () => {
  assert.deepEqual(classifyOfflineCommand("text Mum saying I will be late"), { type: "compose_sms_contact", name: "Mum", message: "I will be late" });
  assert.deepEqual(classifyOfflineCommand("remember buy groceries"), { type: "save_note", content: "buy groceries" });
});

test("accepts common timer phrasing and rejects unsafe durations", () => {
  assert.deepEqual(classifyOfflineCommand("set timer for 2 hours"), { type: "timer", seconds: 7200, label: "2 hours" });
  assert.equal(classifyOfflineCommand("set timer for 0 seconds"), null);
  assert.equal(classifyOfflineCommand("set timer for 25 hours"), null);
});

test("supports device settings, local notes, and contact SMS intents", () => {
  assert.deepEqual(classifyOfflineCommand("go to device settings"), { type: "open_settings" });
  assert.deepEqual(classifyOfflineCommand("save note call the bank tomorrow"), { type: "save_note", content: "call the bank tomorrow" });
  assert.deepEqual(classifyOfflineCommand("message Dad saying I am outside"), { type: "compose_sms_contact", name: "Dad", message: "I am outside" });
});

test("calculator rejects unsupported syntax and oversized results", async () => {
  const { evaluateOfflineExpression } = await import("./offlineCommandRouter.ts");
  assert.throws(() => evaluateOfflineExpression("2 ** 8"));
  assert.throws(() => evaluateOfflineExpression("1 / (3 - 3)"), /zero/);
  assert.throws(() => evaluateOfflineExpression("99999999999999 * 99999999999999"), /invalid or too large/);
});
