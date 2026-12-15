import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { useThreadMessages } from '../../hooks/useFirestoreData';
import { sendThreadMessage } from '../../services/firestoreService';
import type { ChatMessageDoc } from '../../types';
import { formatTimestamp } from '../../utils/format';

export function ThreadChatPanel({
  parentCollection,
  parentId,
  threadOwnerUid,
  fallbackMessages,
  currentUserId,
  currentUserName,
  currentUserEmail,
  currentRole,
  dark = false,
  title = 'Live Chat',
  onToast,
}: {
  parentCollection: 'id_sell_requests' | 'id_inquiries';
  parentId: string;
  threadOwnerUid?: string;
  fallbackMessages?: ChatMessageDoc[];
  currentUserId: string;
  currentUserName: string;
  currentUserEmail?: string;
  currentRole: 'customer' | 'admin';
  dark?: boolean;
  title?: string;
  onToast?: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const messages = useThreadMessages(parentCollection, parentId, fallbackMessages);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await sendThreadMessage({
        parentCollection,
        parentId,
        threadOwnerUid,
        senderId: currentUserId,
        senderName: currentUserName,
        senderEmail: currentUserEmail,
        senderRole: currentRole,
        text,
      });
      setDraft('');
    } catch (err) {
      onToast?.('error', err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border flex flex-col overflow-hidden ${
        dark
          ? 'bg-[#090B10] border-[#282E42] text-[#F8FAFC]'
          : 'bg-[#F4F7FB] border-[#E2E8F0] text-[#0F172A]'
      }`}
    >
      <div
        className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${
          dark ? 'bg-[#131620] border-[#282E42]' : 'bg-white border-[#E2E8F0]'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-bold">
          <MessageSquare
            className={`w-4 h-4 ${dark ? 'text-[#F59E0B]' : 'text-[#0284C7]'}`}
          />
          <span>{title}</span>
        </div>
        <span className={`text-[11px] font-mono ${dark ? 'text-[#94A3B8]' : 'text-[#475569]'}`}>
          {messages.length} msg{messages.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="p-3.5 space-y-2.5 max-h-72 min-h-[180px] overflow-y-auto">
        {messages.length === 0 ? (
          <div
            className={`h-36 flex flex-col items-center justify-center text-center text-xs ${
              dark ? 'text-[#94A3B8]' : 'text-[#475569]'
            }`}
          >
            <p className="font-semibold">No messages yet</p>
            <p className="mt-0.5 text-[11px]">
              Type a message below to chat between Customer and Admin.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderRole === currentRole;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                    isMine
                      ? dark
                        ? 'bg-[#F59E0B] text-[#090B10] font-medium'
                        : 'bg-[#0284C7] text-white'
                      : dark
                        ? 'bg-[#1C2130] text-[#F8FAFC] border border-[#282E42]'
                        : 'bg-white text-[#0F172A] border border-[#E2E8F0]'
                  }`}
                >
                  <div
                    className={`text-[10px] font-bold mb-0.5 ${
                      isMine
                        ? dark
                          ? 'text-[#090B10]/75'
                          : 'text-sky-100'
                        : dark
                          ? 'text-[#F59E0B]'
                          : 'text-[#0284C7]'
                    }`}
                  >
                    {msg.senderRole === 'admin' ? 'Admin' : msg.senderName}
                  </div>
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                </div>
                <span
                  className={`text-[10px] mt-0.5 px-1 ${
                    dark ? 'text-[#94A3B8]' : 'text-[#475569]'
                  }`}
                >
                  {formatTimestamp(msg.createdAt)}
                </span>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSend}
        className={`p-2.5 border-t flex items-center gap-2 ${
          dark ? 'bg-[#131620] border-[#282E42]' : 'bg-white border-[#E2E8F0]'
        }`}
      >
        <input
          type="text"
          maxLength={1000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type your message..."
          className={`flex-1 min-w-0 px-3.5 py-2 rounded-xl border text-xs focus:outline-none ${
            dark
              ? 'bg-[#090B10] border-[#282E42] text-[#F8FAFC] focus:border-[#F59E0B]'
              : 'bg-[#F4F7FB] border-[#E2E8F0] text-[#0F172A] focus:border-[#0284C7]'
          }`}
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 transition-colors shrink-0 ${
            dark
              ? 'bg-[#F59E0B] text-[#090B10] hover:bg-amber-400'
              : 'bg-[#0284C7] text-white hover:bg-sky-700'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
}
