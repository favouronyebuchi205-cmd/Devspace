import assert from "node:assert/strict";
import testCase from "node:test";
import {
  DEVICE_CAPABILITIES,
  getDeviceApprovalRequirement,
  listDeviceCapabilities,
  validateDeviceAction,
} from "../src/device-capabilities.js";

testCase("capability catalog exposes only platform-supported actions", () => {
  const ios = listDeviceCapabilities("ios").map(item => item.id);
  assert.ok(ios.includes("start_screen_share"));
  assert.ok(!ios.includes("call_contact"));
});

testCase("direct calls require exact contact identity and explicit approval", () => {
  assert.equal(getDeviceApprovalRequirement("call_contact"), "explicit_each_time");
  assert.equal(validateDeviceAction("call_contact", { displayName: "Mom" }, "android").ok, false);
  assert.equal(validateDeviceAction("call_contact", { contactId: "contact-123", displayName: "Mom" }, "android").ok, true);
});

testCase("screen sharing is explicit and purpose-bound", () => {
  assert.equal(DEVICE_CAPABILITIES.start_screen_share.confirmation, "explicit_each_time");
  assert.equal(validateDeviceAction("start_screen_share", {}, "android").ok, false);
  assert.equal(validateDeviceAction("start_screen_share", { purpose: "Explain this error on my screen" }, "android").ok, true);
});

testCase("dialer action validates number without claiming a call was placed", () => {
  assert.equal(validateDeviceAction("dial_number", { phoneNumber: "not a number" }, "android").ok, false);
  assert.equal(validateDeviceAction("dial_number", { phoneNumber: "+2348012345678" }, "android").ok, true);
});

testCase("settings targets are allowlisted", () => {
  assert.equal(validateDeviceAction("open_settings", { destination: "developer_options" }, "android").ok, false);
  assert.equal(validateDeviceAction("open_settings", { destination: "wifi" }, "android").ok, true);
});

testCase("message drafts require an exact number, non-empty body and explicit approval", () => {
  assert.equal(getDeviceApprovalRequirement("compose_message"), "explicit_each_time");
  assert.equal(validateDeviceAction("compose_message", { phoneNumber: "not-a-number", message: "Hi", channel: "sms" }, "android").ok, false);
  assert.equal(validateDeviceAction("compose_message", { phoneNumber: "+2348012345678", message: "Hi", channel: "sms" }, "android").ok, true);
  assert.equal(validateDeviceAction("compose_message", { phoneNumber: "+2348012345678", message: "", channel: "sms" }, "android").ok, false);
});
