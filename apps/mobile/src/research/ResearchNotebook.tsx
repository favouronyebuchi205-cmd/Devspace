import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { searchSabiResearch } from "./researchClient";
import { Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

type ResearchNote = {
  id: string;
  question: string;
  summary: string;
  sources: Array<{ title: string; url: string }>;
  createdAt: number;
};

const STORAGE_KEY = "sabi.research-notebook.v1";

export default function ResearchNotebook() {
  const [notes, setNotes] = useState<ResearchNote[]>([]);
  const [question, setQuestion] = useState("");
  const [summary, setSummary] = useState("");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sources, setSources] = useState<Array<{ title: string; url: string }>>([]);
  const [ready, setReady] = useState(false);
  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState("Saved research notes stay on this device.");

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (!active || !raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) setNotes(parsed as ResearchNote[]);
    }).catch(() => setNotice("Could not restore the research notebook.")).finally(() => {
      if (active) setReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(notes))
      .catch(() => setNotice("Research notes could not be saved to device storage."));
  }, [notes, ready]);

  const addSource = () => {
    const title = sourceTitle.trim();
    const url = sourceUrl.trim();
    if (!title || !url) { setNotice("Enter both a source title and URL."); return; }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Only HTTP and HTTPS source links are accepted.");
      if (sources.some((item) => item.url === parsed.href)) throw new Error("That source is already attached.");
      setSources((current) => [...current, { title, url: parsed.href }]);
      setSourceTitle("");
      setSourceUrl("");
      setNotice("Source attached. Open it to verify the original information.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Enter a valid source URL.");
    }
  };

  const runLiveSearch = async () => {
    const prompt = question.trim();
    if (!prompt) { setNotice("Enter a research question first."); return; }
    setSearching(true);
    setNotice("Searching the web through SABI's secured research service…");
    try {
      const result = await searchSabiResearch(prompt, 8);
      const nextSources = result.sources.map((source) => ({ title: source.title, url: source.url }));
      setSources(nextSources);
      setSummary(result.sources.map((source, index) => (index + 1) + ". " + source.title + "\\n" + source.snippet).join("\\n\\n"));
      setNotice(result.sources.length ? "Found " + result.sources.length + " source(s). Review the original pages before relying on important claims, then save the report." : "The search returned no usable sources.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Live research failed. Try again.");
    } finally { setSearching(false); }
  };

  const saveNote = () => {
    const prompt = question.trim();
    const body = summary.trim();
    if (!prompt || !body) { setNotice("Add a research question and a summary before saving."); return; }
    if (sources.length === 0) { setNotice("Attach at least one source link before saving a sourced research note."); return; }
    const note: ResearchNote = { id: String(Date.now()), question: prompt, summary: body, sources, createdAt: Date.now() };
    setNotes((current) => [note, ...current].slice(0, 100));
    setQuestion("");
    setSummary("");
    setSources([]);
    setNotice("Research note saved locally with " + note.sources.length + " source(s).");
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.eyebrow}>RESEARCH LIBRARY</Text>
      <Text style={styles.title}>Save sourced research</Text>
      <Text style={styles.description}>This is a local notebook, not a live search engine. Add findings you have checked and attach the original source links. Live search uses the authenticated Supabase Edge Function. The Tavily API key stays on the server; search snippets are not an AI-verified final report.</Text>
      <TextInput value={question} onChangeText={setQuestion} placeholder="Research question / topic" style={styles.input} />
      <TouchableOpacity disabled={searching} style={[styles.secondaryButton, searching && { opacity: 0.6 }]} onPress={() => void runLiveSearch()}><Text style={styles.secondaryText}>{searching ? "Searching…" : "Search the web with SABI"}</Text></TouchableOpacity>
      <TextInput value={summary} onChangeText={setSummary} placeholder="Your findings and key details…" multiline textAlignVertical="top" style={[styles.input, styles.summary]} />
      <Text style={styles.subheading}>SOURCE LINKS</Text>
      <TextInput value={sourceTitle} onChangeText={setSourceTitle} placeholder="Source title" style={styles.input} />
      <TextInput value={sourceUrl} onChangeText={setSourceUrl} placeholder="https://example.com/article" autoCapitalize="none" keyboardType="url" style={styles.input} />
      <TouchableOpacity style={styles.secondaryButton} onPress={addSource}><Text style={styles.secondaryText}>+ Attach source</Text></TouchableOpacity>
      {sources.map((source, index) => (
        <View key={source.url} style={styles.sourceRow}>
          <Text style={styles.sourceText}>{index + 1}. {source.title}</Text>
          <TouchableOpacity onPress={() => setSources((current) => current.filter((item) => item.url !== source.url))}><Text style={styles.remove}>Remove</Text></TouchableOpacity>
        </View>
      ))}
      <TouchableOpacity style={styles.button} onPress={saveNote}><Text style={styles.buttonText}>Save research note</Text></TouchableOpacity>
      <Text style={styles.notice}>{notice}</Text>
      <View style={styles.divider} />
      <Text style={styles.subheading}>SAVED NOTES · {notes.length}</Text>
      {notes.length === 0 ? <Text style={styles.empty}>No research notes saved yet.</Text> : notes.map((note) => (
        <View key={note.id} style={styles.note}>
          <Text style={styles.noteQuestion}>{note.question}</Text>
          <Text style={styles.noteBody}>{note.summary}</Text>
          {note.sources.map((source, index) => (
            <TouchableOpacity key={source.url} onPress={() => Linking.openURL(source.url).catch(() => setNotice("Could not open this source link."))}>
              <Text style={styles.link}>[{index + 1}] {source.title} ↗</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity onPress={() => setNotes((current) => current.filter((item) => item.id !== note.id))}><Text style={styles.removeNote}>Delete note</Text></TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 15, marginTop: 12 },
  eyebrow: { color: "#5577A5", fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  title: { color: "#172B4D", fontSize: 17, fontWeight: "800", marginTop: 5 },
  description: { color: "#748197", fontSize: 10, lineHeight: 16, marginTop: 6, marginBottom: 10 },
  input: { minHeight: 39, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 9, padding: 10, color: "#30425A", fontSize: 11, marginTop: 7 },
  summary: { minHeight: 90 },
  subheading: { color: "#8793A5", fontSize: 9, fontWeight: "800", letterSpacing: 1, marginTop: 12 },
  secondaryButton: { alignSelf: "flex-start", backgroundColor: "#EAF0F7", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9, marginTop: 8 },
  secondaryText: { color: "#315986", fontSize: 10, fontWeight: "800" },
  sourceRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: "#EEF1F5" },
  sourceText: { color: "#43546C", fontSize: 10, flex: 1 },
  remove: { color: "#A04B4B", fontSize: 9, fontWeight: "700" },
  button: { alignSelf: "flex-start", backgroundColor: "#203B60", padding: 11, borderRadius: 9, marginTop: 10 },
  buttonText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  notice: { color: "#6F7D91", fontSize: 9, lineHeight: 14, marginTop: 9 },
  divider: { height: 1, backgroundColor: "#EEF1F5", marginTop: 14 },
  empty: { color: "#9AA6B6", fontSize: 10, marginTop: 9 },
  note: { borderWidth: 1, borderColor: "#E7ECF2", borderRadius: 9, padding: 10, marginTop: 9 },
  noteQuestion: { color: "#263A55", fontSize: 11, fontWeight: "800" },
  noteBody: { color: "#53647B", fontSize: 10, lineHeight: 16, marginTop: 6 },
  link: { color: "#315F94", fontSize: 9, marginTop: 7 },
  removeNote: { color: "#A04B4B", fontSize: 9, fontWeight: "700", marginTop: 9, alignSelf: "flex-start" }
});
