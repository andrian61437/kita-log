import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  FlatList,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { sendChatMessage } from '../services/geminiService';
import { deleteDocument, getDocuments } from '../services/firestoreService';
import { t } from '../styles/designSystem';

const QUICK_PROMPTS = [
  'How is my profit this month?',
  'Which items need restocking?',
  'Summary of unpaid utang',
  'How can I boost my top sellers?',
];

const WELCOME_MESSAGE = {
  role: 'assistant',
  text: "Hi! I'm connected to your active business data. Ask me about your monthly profit, low-stock items, unpaid utang, or pricing strategies!",
};

const ChatbotScreen = ({ onClose, navigation }) => {
  const insets = useSafeAreaInsets();
  const { user, activeBusiness, activeBusinessId } = useAuth();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [chatId, setChatId] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const flatListRef = useRef(null);

  const handleClose = () => {
    if (onClose) onClose();
    else navigation?.goBack?.();
  };

  useEffect(() => {
    const loadHistory = async () => {
      if (!user) {
        setLoadingHistory(false);
        return;
      }
      try {
        const chats = await getDocuments(
          'chat_history',
          [{ field: 'user_id', operator: '==', value: user.uid }],
          { orderByField: 'updated_at', orderDirection: 'desc', limit: 1 }
        );
        if (chats.length > 0) {
          const latest = chats[0];
          setChatId(latest.id);
          setMessages(
            latest.messages || [{ ...WELCOME_MESSAGE, timestamp: new Date().toISOString() }]
          );
        } else {
          setMessages([{ ...WELCOME_MESSAGE, timestamp: new Date().toISOString() }]);
        }
      } catch (error) {
        console.warn('Failed to load chat history:', error?.message);
        setMessages([{ ...WELCOME_MESSAGE, timestamp: new Date().toISOString() }]);
      } finally {
        setLoadingHistory(false);
      }
    };
    loadHistory();
  }, [user]);

  const handleClearChat = async () => {
    const oldChatId = chatId;
    setChatId(null);
    setMessages([{ ...WELCOME_MESSAGE, timestamp: new Date().toISOString() }]);
    if (oldChatId) {
      await deleteDocument('chat_history', oldChatId).catch(() => {});
    }
  };

  const sendMessage = async (overrideText) => {
    const textToSend = (typeof overrideText === 'string' ? overrideText : input).trim();
    if (!textToSend || loading) return;

    setInput('');
    setLoading(true);

    const tempUserMsg = {
      role: 'user',
      text: textToSend,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const result = await sendChatMessage(textToSend, chatId, activeBusinessId);

      if (result?.chatId && !chatId) {
        setChatId(result.chatId);
      }

      if (Array.isArray(result?.messages)) {
        setMessages(result.messages);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: result?.response || 'No response received.',
            timestamp: new Date().toISOString(),
          },
        ]);
      }

      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (error) {
      console.warn('Send message error:', error?.message);
      const errMsg =
        error?.message ||
        'Could not reach KITA-LOG AI right now. Please check your internet connection or restart Expo (npx expo start --web -c).';
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: errMsg,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const renderMessage = ({ item }) => {
    const isUser = item.role === 'user';
    return (
      <View style={[styles.messageRow, isUser ? styles.userRow : styles.assistantRow]}>
        <View style={[styles.messageBubble, isUser ? styles.userBubble : styles.assistantBubble]}>
          <Text style={[styles.messageText, isUser ? styles.userText : styles.assistantText]}>
            {item.text}
          </Text>
          <Text style={[styles.messageTime, isUser && { color: 'rgba(255,255,255,0.75)' }]}>
            {item.timestamp
              ? new Date(item.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : ''}
          </Text>
        </View>
      </View>
    );
  };

  if (loadingHistory) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={t.colors.primary} />
        <Text style={styles.loadingText}>Loading KITA-LOG AI...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.surface} />

      <View style={styles.header}>
        <TouchableOpacity onPress={handleClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={t.colors.dark} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.avatar}>
            <Ionicons name="sparkles" size={18} color={t.colors.white} />
          </View>
          <View>
            <Text style={styles.headerTitle}>KITA-LOG AI</Text>
            {activeBusiness?.business_name ? (
              <Text style={styles.headerBizSub}>{activeBusiness.business_name}</Text>
            ) : null}
          </View>
        </View>
        <TouchableOpacity style={styles.clearBtn} onPress={handleClearChat}>
          <Ionicons name="refresh-outline" size={20} color={t.colors.medium} />
        </TouchableOpacity>
      </View>

      <FlatList
        ref={flatListRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(_, index) => index.toString()}
        contentContainerStyle={styles.messageList}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <View style={styles.promptStrip}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.promptRow}>
              {QUICK_PROMPTS.map((q) => (
                <TouchableOpacity
                  key={q}
                  style={styles.promptChip}
                  onPress={() => sendMessage(q)}
                  disabled={loading}
                >
                  <Ionicons name="sparkles-outline" size={13} color={t.colors.primary} />
                  <Text style={styles.promptChipText}>{q}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>

        <View
          style={[
            styles.inputContainer,
            { paddingBottom: Math.max(insets.bottom, t.spacing.md) },
          ]}
        >
          <TextInput
            style={styles.input}
            placeholder="Ask about sales, profit, utang, stock..."
            placeholderTextColor={t.colors.medium}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => sendMessage()}
            returnKeyType="send"
            multiline
            maxLength={500}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
            onPress={() => sendMessage()}
            disabled={!input.trim() || loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color={t.colors.white} />
            ) : (
              <Ionicons name="send" size={18} color={t.colors.white} />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: t.colors.background },
  center: { justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, fontFamily: t.typography.body, color: t.colors.medium },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.colors.surface, paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.md, borderBottomWidth: 1, borderBottomColor: t.colors.border },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-start' },
  headerCenter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: t.colors.primary, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 17, fontFamily: t.typography.heading, fontWeight: '800', color: t.colors.dark },
  headerBizSub: { fontSize: 11, fontFamily: t.typography.bodyMedium, color: t.colors.medium },
  clearBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'flex-end' },
  messageList: { padding: t.spacing.lg, paddingBottom: t.spacing.xl, flexGrow: 1 },
  messageRow: { marginBottom: t.spacing.md },
  userRow: { alignItems: 'flex-end' },
  assistantRow: { alignItems: 'flex-start' },
  messageBubble: { maxWidth: '82%', padding: t.spacing.lg, borderRadius: 16, ...t.shadows.sm },
  userBubble: { backgroundColor: t.colors.primary, borderBottomRightRadius: 4 },
  assistantBubble: { backgroundColor: t.colors.surface, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: t.colors.border },
  messageText: { fontSize: 15, fontFamily: t.typography.body, lineHeight: 22 },
  userText: { color: t.colors.white },
  assistantText: { color: t.colors.dark },
  messageTime: { fontSize: 10, fontFamily: t.typography.body, color: t.colors.medium, marginTop: 4, alignSelf: 'flex-end' },
  promptStrip: { backgroundColor: t.colors.surface, paddingHorizontal: t.spacing.md, paddingTop: 8 },
  promptRow: { flexDirection: 'row', gap: 8 },
  promptChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.colors.primaryLight, borderRadius: t.radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  promptChipText: { fontSize: 12, fontFamily: t.typography.bodySemiBold, color: t.colors.primary },
  inputContainer: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.sm, backgroundColor: t.colors.surface, borderTopWidth: 1, borderTopColor: t.colors.border, gap: t.spacing.md },
  input: { flex: 1, backgroundColor: t.colors.background, borderRadius: t.radius.input, borderWidth: 1.5, borderColor: t.colors.border, paddingHorizontal: t.spacing.lg, paddingTop: 12, paddingBottom: 12, fontSize: 15, fontFamily: t.typography.body, color: t.colors.dark, maxHeight: 100, minHeight: 44 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: t.colors.primary, justifyContent: 'center', alignItems: 'center', ...t.shadows.md },
  sendBtnDisabled: { backgroundColor: t.colors.medium, opacity: 0.5 },
});

export default ChatbotScreen;
