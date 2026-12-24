import React, { useCallback, useEffect, useState } from "react";
import { Alert, AppState, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import {
  addMessageNotificationListener,
  getRecentMessageNotifications,
  isDeviceControlAvailable,
  isNotificationAccessEnabled,
  openNotificationAccessSettings,
  replyToNotification,
  setMessagingProcessingEnabled,
  type MessageNotification
} from "../../modules/sabi-screen-capture/src/SabiDeviceControl";

type Props = { permissionEnabled: boolean; onAudit?: (event: string, detail: string) => void };

export default function MessagingPanel({ permissionEnabled, onAudit }: Props) {
  const [access, setAccess] = useState(false);
  const [items, setItems] = useState<MessageNotification[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("");
  const [replyingKey, setReplyingKey] = useState<string | null>(null);

  const refresh = useCallback(() => {
    const enabled = isDeviceControlAvailable && isNotificationAccessEnabled();
    setAccess(enabled);
    setItems(enabled ? getRecentMessageNotifications() : []);
  }, []);

  useEffect(() => {
    setMessagingProcessingEnabled(permissionEnabled && Platform.OS === "android");
    if (!permissionEnabled) { setItems([]); setDrafts({}); setReplyingKey(null); setStatus("Messaging access disabled; previews and unsent drafts cleared."); }
  }, [permissionEnabled]);

  useEffect(() => {
    refresh();
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh(); else { setItems([]); setDrafts({}); setReplyingKey(null); }
    });
    const notificationSub = addMessageNotificationListener(refresh);
    return () => { appStateSub.remove(); notificationSub.remove(); };
  }, [refresh]);

  const enable = async () => {
    try {
      await openNotificationAccessSettings();
      setStatus("Enable SABI AI message notifications in Android Settings, then return here.");
      onAudit?.("Messaging access settings opened", "Android notification access requested");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not open notification access settings.");
    }
  };

  const sendReply = (item: MessageNotification) => {
    const draft = drafts[item.key] ?? "";
    if (!item.canReply) {
      setStatus("This notification does not provide a supported quick-reply action. Use the app's normal reply screen.");
      return;
    }
    if (!draft.trim()) return;
    if (draft.length > 2000) { setStatus("Replies are limited to 2,000 characters."); return; }
    if (replyingKey) return;
    Alert.alert("Confirm message reply", `Send this reply to ${item.title} using the notification's supported reply action?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Send reply", onPress: () => {
        setReplyingKey(item.key);
        void replyToNotification(item.key, draft.trim())
          .then((ok) => {
            setStatus(ok ? "Reply submitted to the messaging app." : "The messaging app did not accept this quick reply.");
            onAudit?.(ok ? "Message reply submitted" : "Message reply failed", item.packageName + " · reply text not logged");
            if (ok) setDrafts((current) => ({ ...current, [item.key]: "" }));
            refresh();
          })
          .catch((error) => setStatus(error instanceof Error ? error.message : "Reply failed."))
          .finally(() => setReplyingKey(null));
      } }
    ]);
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>MESSAGING & QUICK REPLIES</Text>
      <Text style={styles.description}>Reads only message notifications from supported messaging apps after you enable Android Notification Access. Replies use the app's own notification quick-reply action and always require confirmation. SABI does not read message databases.</Text>
      {Platform.OS !== "android" ? (
        <Text style={styles.notice}>iOS does not allow third-party access to SMS/iMessage notifications. Use the system message composer or supported app actions.</Text>
      ) : !isDeviceControlAvailable ? (
        <Text style={styles.notice}>This integration requires the custom Android SABI build.</Text>
      ) : !permissionEnabled ? (
        <Text style={styles.notice}>Turn on the Messaging permission in SABI AI Privacy & Permissions before connecting notification access.</Text>
      ) : !access ? (
        <TouchableOpacity style={styles.enableButton} onPress={() => void enable()}>
          <Text style={styles.enableText}>Enable message notification access</Text>
        </TouchableOpacity>
      ) : (
        <>
          <View style={styles.row}>
            <Text style={styles.status}>Notification access connected</Text>
            <TouchableOpacity onPress={refresh}><Text style={styles.refresh}>Refresh</Text></TouchableOpacity>
          </View>
          {items.length === 0 ? <Text style={styles.notice}>No recent supported message notifications. New notifications appear here while access is enabled.</Text> : items.map((item) => (
            <View key={item.key} style={styles.messageCard}>
              <Text style={styles.sender}>{item.title}</Text>
              <Text style={styles.app}>{item.packageName}</Text>
              <Text style={styles.message}>{item.text}</Text>
              {item.canReply ? (
                <>
                  <TextInput
                    value={drafts[item.key] ?? ""}
                    onChangeText={(value) => setDrafts((current) => ({ ...current, [item.key]: value }))}
                    placeholder="Write a reply…"
                    maxLength={2000}
                    editable={replyingKey !== item.key}
                    style={styles.input}
                  />
                  <TouchableOpacity style={styles.replyButton} disabled={replyingKey !== null} onPress={() => sendReply(item)}>
                    <Text style={styles.replyText}>{replyingKey === item.key ? "Sending…" : "Confirm and reply"}</Text>
                  </TouchableOpacity>
                </>
              ) : <Text style={styles.notice}>No quick-reply action is available for this notification.</Text>}
            </View>
          ))}
        </>
      )}
      {status ? <Text style={styles.status}>{status}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, padding: 11, marginTop: 8, backgroundColor: "#F9FBFD" },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  description: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 6 },
  notice: { color: "#946B36", fontSize: 9, lineHeight: 14, marginTop: 8 },
  enableButton: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 9 },
  enableText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 9 },
  status: { color: "#52647C", fontSize: 9, lineHeight: 14, marginTop: 7 },
  refresh: { color: "#294A70", fontSize: 9, fontWeight: "800" },
  messageCard: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 8, padding: 9, marginTop: 9, backgroundColor: "#FFFFFF" },
  sender: { color: "#30425A", fontSize: 10, fontWeight: "800" },
  app: { color: "#8793A5", fontSize: 8, marginTop: 2 },
  message: { color: "#52647C", fontSize: 10, lineHeight: 15, marginTop: 6 },
  input: { minHeight: 40, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 8, padding: 8, color: "#30425A", backgroundColor: "#FFFFFF", fontSize: 10, marginTop: 7 },
  replyButton: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8, marginTop: 7 },
  replyText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" }
});
