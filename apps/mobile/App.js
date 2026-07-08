import { useEffect, useState, useRef } from 'react';
import {
  SafeAreaView, View, Text, TextInput, TouchableOpacity, FlatList,
  KeyboardAvoidingView, Platform, ActivityIndicator, StyleSheet,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { loadConnection, forgetConnection, pair, chat } from './src/api';

export default function App() {
  const [conn, setConn] = useState(null);       // { serverUrl, token, name }
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState([]); // { role, content }
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    loadConnection().then(({ serverUrl, token }) => {
      if (serverUrl && token) setConn({ serverUrl, token, name: 'Aiuto.live' });
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}><ActivityIndicator color="#d97a4e" /></SafeAreaView>
    );
  }

  if (!conn) {
    return <PairScreen onPaired={setConn} />;
  }

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    try {
      const reply = await chat(conn.serverUrl, conn.token, next);
      setMessages([...next, { role: 'assistant', content: reply }]);
    } catch (e) {
      setMessages([...next, { role: 'assistant', content: `⚠ ${e.message}` }]);
    } finally {
      setBusy(false);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    }
  };

  const disconnect = async () => { await forgetConnection(); setConn(null); setMessages([]); };

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>{conn.name}</Text>
        <TouchableOpacity onPress={disconnect}><Text style={styles.link}>Disconnect</Text></TouchableOpacity>
      </View>
      <FlatList
        ref={listRef}
        style={styles.list}
        contentContainerStyle={{ padding: 12, gap: 10 }}
        data={messages}
        keyExtractor={(_, i) => String(i)}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.role === 'user' ? styles.user : styles.assistant]}>
            <Text style={styles.bubbleText}>{item.content}</Text>
          </View>
        )}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
      />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Ask Aiuto…"
            placeholderTextColor="#9aa2b1"
            multiline
          />
          <TouchableOpacity style={[styles.sendBtn, busy && { opacity: 0.5 }]} onPress={send} disabled={busy}>
            <Text style={styles.sendText}>{busy ? '…' : 'Send'}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PairScreen({ onPaired }) {
  const [serverUrl, setServerUrl] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(''); setBusy(true);
    try {
      const res = await pair(serverUrl, code.trim());
      onPaired(res);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.pairBox}>
        <Text style={styles.title}>Connect to Aiuto.live</Text>
        <Text style={styles.hint}>
          On your desktop, open Aiuto.live and click “Connect phone”. Enter the address and code it shows.
        </Text>
        <Text style={styles.label}>Server address</Text>
        <TextInput
          style={styles.field}
          value={serverUrl}
          onChangeText={setServerUrl}
          placeholder="http://192.168.1.20:8787"
          placeholderTextColor="#9aa2b1"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Text style={styles.label}>Pairing code</Text>
        <TextInput
          style={styles.field}
          value={code}
          onChangeText={setCode}
          placeholder="6-digit code"
          placeholderTextColor="#9aa2b1"
          keyboardType="number-pad"
          maxLength={6}
        />
        {err ? <Text style={styles.err}>⚠ {err}</Text> : null}
        <TouchableOpacity style={[styles.sendBtn, styles.pairBtn]} onPress={submit} disabled={busy}>
          <Text style={styles.sendText}>{busy ? 'Connecting…' : 'Connect'}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0f1115' },
  center: { flex: 1, backgroundColor: '#0f1115', alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 14, borderBottomWidth: 1, borderBottomColor: '#262b36',
  },
  title: { color: '#e7e9ee', fontSize: 18, fontWeight: '700' },
  link: { color: '#d97a4e', fontSize: 14 },
  list: { flex: 1 },
  bubble: { padding: 12, borderRadius: 12, maxWidth: '85%' },
  user: { backgroundColor: '#2a3140', alignSelf: 'flex-end' },
  assistant: { backgroundColor: '#1e222b', alignSelf: 'flex-start' },
  bubbleText: { color: '#e7e9ee', fontSize: 15, lineHeight: 21 },
  composer: {
    flexDirection: 'row', gap: 8, padding: 12,
    borderTopWidth: 1, borderTopColor: '#262b36', alignItems: 'flex-end',
  },
  input: {
    flex: 1, color: '#e7e9ee', backgroundColor: '#1e222b', borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, maxHeight: 120, fontSize: 15,
  },
  sendBtn: { backgroundColor: '#d97a4e', borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12 },
  sendText: { color: '#fff', fontWeight: '700' },
  pairBox: { padding: 24, gap: 10, marginTop: 40 },
  pairBtn: { marginTop: 16, alignItems: 'center' },
  hint: { color: '#9aa2b1', fontSize: 14, lineHeight: 20, marginBottom: 8 },
  label: { color: '#9aa2b1', fontSize: 13, marginTop: 8 },
  field: {
    color: '#e7e9ee', backgroundColor: '#1e222b', borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 12, fontSize: 15,
  },
  err: { color: '#e06c6c', fontSize: 14 },
});
