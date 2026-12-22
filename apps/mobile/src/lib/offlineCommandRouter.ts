export type OfflineCommand =
  | { type: "open_settings" }
  | { type: "call"; number: string }
  | { type: "call_contact"; name: string }
  | { type: "compose_sms_contact"; name: string; message: string }
  | { type: "save_note"; content: string }
  | { type: "compose_sms"; number: string; message: string }
  | { type: "calculate"; expression: string }
  | { type: "timer"; seconds: number; label: string }
  | { type: "tell_time" }
  | { type: "help" };

const cleanNumber = (value: string) => value.replace(/[ ()-]/g, "");

export function evaluateOfflineExpression(expression: string): number {
  const source = expression.trim();
  if (!source || source.length > 100) throw new Error("Enter a shorter arithmetic expression.");
  const tokens = source.match(/\d+(?:\.\d+)?|[()+\-*/%]/g) ?? [];
  if (tokens.join("") !== source.replace(/\s+/g, "") || tokens.length > 50) {
    throw new Error("Use only numbers, parentheses, +, -, ×, ÷, * or /.");
  }
  let index = 0;
  const factor = (): number => {
    const token = tokens[index++];
    if (token === "+" || token === "-") {
      const value = factor();
      return token === "-" ? -value : value;
    }
    if (token === "(") {
      const value = expressionValue();
      if (tokens[index++] !== ")") throw new Error("Check your parentheses.");
      return value;
    }
    if (!token || !/^\\d+(?:\\.\\d+)?$/.test(token)) {
      throw new Error("Use only numbers, parentheses, +, -, ×, ÷, * or /.");
    }
    const value = Number(token);
    if (!Number.isFinite(value)) throw new Error("Invalid number in calculation.");
    return value;
  };
  const term = (): number => {
    let value = factor();
    while (["*", "/", "%"].includes(tokens[index] ?? "")) {
      const operator = tokens[index++];
      const right = factor();
      if ((operator === "/" || operator === "%") && right === 0) throw new Error("You cannot divide by zero.");
      value = operator === "*" ? value * right : operator === "/" ? value / right : value % right;
    }
    return value;
  };
  const expressionValue = (): number => {
    let value = term();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const operator = tokens[index++];
      const right = term();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  };
  const result = expressionValue();
  if (index !== tokens.length || !Number.isFinite(result) || Math.abs(result) > 1e12) {
    throw new Error("That calculation is invalid or too large.");
  }
  return result;
}

export function classifyOfflineCommand(input: string): OfflineCommand | null {
  const command = input.trim();
  const normalized = command.toLowerCase();
  if (/^(open|go to) (phone |device )?settings$/.test(normalized)) return { type: "open_settings" };
  if (/^(what time is it|tell me the time|current time)$/.test(normalized)) return { type: "tell_time" };
  if (/^(what can you do offline|offline help|help offline)$/.test(normalized)) return { type: "help" };
  const timerMatch = command.match(/^(?:set )?(?:a )?timer(?: for)?\\s+(\\d{1,3})\\s+(seconds?|minutes?|hours?)$/i);
  if (timerMatch) {
    const amount = Number(timerMatch[1]);
    const unit = timerMatch[2].toLowerCase();
    const seconds = amount * (unit.startsWith("hour") ? 3600 : unit.startsWith("minute") ? 60 : 1);
    if (amount > 0 && seconds <= 86400) return { type: "timer", seconds, label: amount + " " + unit };
  }
  const calculation = command.match(/^(?:calculate|calc|what is)\s+([0-9.()+\-*/%\s×÷]+)\??$/i);
  if (calculation) {
    const expression = calculation[1].replace(/×/g, "*").replace(/÷/g, "/").trim();
    try { evaluateOfflineExpression(expression); return { type: "calculate", expression }; }
    catch { return null; }
  }
  const callMatch = command.match(/^(call|dial)\s+([+0-9][+0-9 ()-]{5,})$/i);
  if (callMatch) {
    const number = cleanNumber(callMatch[2]);
    if (/^\+?[0-9]{7,15}$/.test(number)) return { type: "call", number };
  }
  const contactSms = command.match(/^(?:text|sms|message)\\s+(?:my\\s+)?([a-z][a-z .'-]{0,59})\\s+(?:saying|that says)\\s+(.+)$/i);
  if (contactSms) return { type: "compose_sms_contact", name: contactSms[1].trim(), message: contactSms[2].slice(0, 2000) };
  const note = command.match(/^(?:remember|save note|note this)\\s+(.+)$/i);
  if (note) return { type: "save_note", content: note[1].slice(0, 2000) };
  const contactCall = command.match(/^(?:call|dial)\\s+(?:my\\s+)?([a-z][a-z .'-]{0,59})$/i);
  if (contactCall) return { type: "call_contact", name: contactCall[1].trim() };
  const smsMatch = command.match(/^(text|sms|message)\s+([+0-9][+0-9 ()-]{5,})\s+(saying|that says)\s+(.+)$/i);
  if (smsMatch) {
    const number = cleanNumber(smsMatch[2]);
    if (/^\+?[0-9]{7,15}$/.test(number)) return { type: "compose_sms", number, message: smsMatch[4].slice(0, 2000) };
  }
  return null;
}
