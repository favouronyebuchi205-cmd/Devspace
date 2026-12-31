import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { searchMemories, selectRelevantMemories } from "../memory/localMemory";

type Props = {
  memories: string[];
  onUseContext: (context: string) => void;
};

export default function MemorySpecialistPanel({ memories, onUseContext }: Props) {
  const [prompt, setPrompt] = useState("");
  const matches = useMemo(() => searchMemories(memories, prompt).slice(0, 8), [memories, prompt]);
  const context = useMemo(() => selectRelevantMemories(memories, prompt).join("\n\n"), [memories, prompt]);

  return (
    <View style={styles.panel}>
      <Text style={styles.eyebrow}>SPECIALIST · ON-DEVICE MEMORY</Text>
      <Text style={styles.title}>Memory specialist</Text>
      <Text style={styles.description}>Finds relevant saved notes for your current task. Notes remain on this device; nothing is changed or sent to a network by this retrieval tool.</Text>
      <TextInput
        value={prompt}
        onChangeText={setPrompt}
        placeholder="What should SABI remember for this task?"
        style={styles.input}
        autoCapitalize="none"
      />
      {prompt.trim() ? (
        matches.length ? matches.map((match) => (
          <View key={match.index + "-" + match.text} style={styles.match}>
            <Text style={styles.matchScore}>RELEVANCE {match.score}</Text>
            <Text style={styles.matchText}>{match.text}</Text>
          </View>
        )) : <Text style={styles.empty}>No saved notes match this prompt.</Text>
      ) : <Text style={styles.empty}>{memories.length} saved note(s) available for relevant retrieval.</Text>}
      <TouchableOpacity
        disabled={!context}
        onPress={() => onUseContext(context)}
        style={[styles.button, !context && styles.disabled]}
      >
        <Text style={styles.buttonText}>Use relevant notes in chat</Text>
      </TouchableOpacity>
      <Text style={styles.footnote}>Retrieval is capped at 8 notes and 1,800 characters. Review the inserted context before sending your message.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 12, padding: 11, backgroundColor: "#FFFFFF", marginTop: 10 },
  eyebrow: { color: "#5577A5", fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  title: { color: "#203B60", fontSize: 13, fontWeight: "800", marginTop: 4 },
  description: { color: "#7C8A9D", fontSize: 9, lineHeight: 14, marginTop: 5 },
  input: { minHeight: 38, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 8, padding: 9, color: "#30425A", fontSize: 10, marginTop: 8 },
  match: { borderBottomWidth: 1, borderBottomColor: "#EEF1F5", paddingVertical: 7 },
  matchScore: { color: "#6E86A8", fontSize: 7, fontWeight: "800" },
  matchText: { color: "#40516A", fontSize: 9, lineHeight: 14, marginTop: 3 },
  empty: { color: "#96A1B0", fontSize: 9, marginTop: 8 },
  button: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9, marginTop: 9 },
  disabled: { opacity: 0.4 },
  buttonText: { color: "#FFFFFF", fontSize: 8, fontWeight: "800" },
  footnote: { color: "#9AA5B3", fontSize: 8, lineHeight: 12, marginTop: 7 }
});
