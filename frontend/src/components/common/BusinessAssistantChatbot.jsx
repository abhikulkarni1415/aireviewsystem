import { MessageCircle, Send, X, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { askBusinessAssistant } from "../../services/aiAssistantService";

const STARTER_QUESTIONS = [
  "What is WordOnMap's motive in simple words?",
  "How will this help my business profit?",
  "Why should I buy a plan now?",
];

function BusinessAssistantChatbot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text:
        "Hi! I am your WordOnMap assistant. Ask me about our motive, your business profit, and why a plan can help you grow.",
    },
  ]);

  const canSend = useMemo(() => input.trim().length > 0 && !loading, [input, loading]);

  const pushUserAndAssistant = async (messageText) => {
    const text = String(messageText || "").trim();
    if (!text) return;

    const userMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);

    try {
      const reply = await askBusinessAssistant(text);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: reply.text,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="assistant-fab"
          onClick={() => setOpen(true)}
          aria-label="Open AI assistant"
        >
          <MessageCircle size={20} />
          Ask AI
        </button>
      )}

      {open && (
        <section className="assistant-panel" aria-label="Business assistant chat">
          <header className="assistant-header">
            <div>
              <p className="assistant-kicker">Smart Help</p>
              <h4>WordOnMap AI Assistant</h4>
            </div>
            <button
              type="button"
              className="assistant-close"
              onClick={() => setOpen(false)}
              aria-label="Close AI assistant"
            >
              <X size={18} />
            </button>
          </header>

          <div className="assistant-starters">
            {STARTER_QUESTIONS.map((question) => (
              <button
                key={question}
                type="button"
                className="assistant-chip"
                onClick={() => void pushUserAndAssistant(question)}
                disabled={loading}
              >
                <Sparkles size={13} />
                {question}
              </button>
            ))}
          </div>

          <div className="assistant-messages">
            {messages.map((message) => (
              <article
                key={message.id}
                className={message.role === "user" ? "assistant-msg user" : "assistant-msg assistant"}
              >
                <p>{message.text}</p>
              </article>
            ))}
            {loading && (
              <article className="assistant-msg assistant">
                <p>Thinking...</p>
              </article>
            )}
          </div>

          <form
            className="assistant-input-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (!canSend) return;
              void pushUserAndAssistant(input);
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask in simple words..."
              maxLength={400}
            />
            <button type="submit" className="btn btn-primary" disabled={!canSend}>
              <Send size={16} />
            </button>
          </form>
        </section>
      )}
    </>
  );
}

export default BusinessAssistantChatbot;
