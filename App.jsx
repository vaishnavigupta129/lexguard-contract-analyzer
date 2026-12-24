import React, { useState, useRef, useEffect } from 'react';
import './App.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

export default function App() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [activePara, setActivePara] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speakingIdx, setSpeakingIdx] = useState(null);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [sessions, setSessions] = useState([
    {
      id: 'session-1',
      title: 'Contract Advisory',
      messages: [{ role: 'assistant', content: 'Welcome to LexGuard Intelligence. How can I assist you with your contract risk assessment today?' }]
    }
  ]);
  const [activeSessionId, setActiveSessionId] = useState('session-1');

  const fileInputRef = useRef(null);
  const chatEndRef = useRef(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];

  const speak = (text, idx = null) => {
    if (!voiceEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    setSpeakingIdx(idx);
    utterance.onend = () => setSpeakingIdx(null);
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    if (voiceEnabled) speak("LexGuard Legal Contract Intelligence active. Ready for analysis.");
    return () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession.messages]);

  const handleFileSelect = (selectedFile) => {
    if (!selectedFile) return;
    const filename = selectedFile.name.toLowerCase();
    if (['.pdf', '.docx', '.txt'].some((ext) => filename.endsWith(ext))) {
      setFile(selectedFile);
      speak(`Selected file ${selectedFile.name}. Click Analyze Contract to begin.`);
    } else {
      speak("Unsupported file format.");
      alert('Invalid file format. Please upload a PDF, DOCX, or TXT file.');
    }
  };

  const handleAnalyze = async (e) => {
    if (e) e.preventDefault();
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    setLoading(true);
    speak("Scanning document structure and identifying legal liabilities.");

    try {
      const res = await fetch(`${API_BASE_URL}/analyze`, { method: 'POST', body: formData });
      if (!res.ok) throw new Error((await res.json()).detail || 'Analysis request failed.');
      const data = await res.json();
      setReport(data);
      speak(`Analysis completed. Overall rating is ${data.overall_risk_score}.`);
    } catch (err) {
      speak("Analysis failed.");
      alert(`Analysis failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleNewChat = () => {
    const newId = `session-${Date.now()}`;
    const newSession = {
      id: newId,
      title: `Session ${sessions.length + 1}`,
      messages: [{ role: 'assistant', content: 'New session initialized. How can I help with this contract?' }]
    };
    setSessions((prev) => [...prev, newSession]);
    setActiveSessionId(newId);
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userText = chatInput;
    setChatInput('');

    const updatedMessages = [...activeSession.messages, { role: 'user', content: userText }];
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSessionId ? { ...s, messages: updatedMessages } : s))
    );
    setChatLoading(true);

    const contractContext = report?.paragraphs ? report.paragraphs.join("\n\n") : "";

    try {
      const res = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: userText,
          contract_context: contractContext,
          history: updatedMessages
        }),
      });
      const data = await res.json();
      const aiReply = { role: 'assistant', content: data.response };

      setSessions((prev) =>
        prev.map((s) => (s.id === activeSessionId ? { ...s, messages: [...updatedMessages, aiReply] } : s))
      );
      if (voiceEnabled) speak(data.response);
    } catch (err) {
      const errorMsg = { role: 'assistant', content: 'Unable to reach Legal Assistant backend.' };
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSessionId ? { ...s, messages: [...updatedMessages, errorMsg] } : s))
      );
    } finally {
      setChatLoading(false);
    }
  };

  const scrollToParagraph = (idx, speakText) => {
    setActivePara(idx);
    document.getElementById(`para-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (speakText) speak(speakText, idx);
  };

  const handleReset = () => {
    setReport(null);
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const highCount = report?.flagged_clauses?.filter((f) => f.severity === 'HIGH').length || 0;
  const medCount = report?.flagged_clauses?.filter((f) => f.severity === 'MEDIUM').length || 0;
  const totalFlags = report?.flagged_clauses?.length || 0;
  const safeCount = Math.max(0, (report?.total_paragraphs || 0) - totalFlags);

  const filteredFlags = report?.flagged_clauses?.filter((flag) => {
    const matchesSeverity = filter === 'ALL' || flag.severity === filter;
    const matchesSearch = [flag.clause_type, flag.reason, flag.recommended_action, flag.source]
      .some((field) => (field || '').toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesSeverity && matchesSearch;
  });

  return (
    <div className="app-container">
      <header className="legal-header">
        <div className="brand">
          <div className="brand-logo">⚖️</div>
          <div>
            <h1>LEXGUARD</h1>
            <div className="brand-subtitle">AI Contract Risk & Compliance Auditor</div>
          </div>
        </div>
        <div className="header-hud">
          <div className="system-status"><span className="pulse-dot"></span> SYSTEM ONLINE</div>
          <button
            className={`voice-toggle-btn ${voiceEnabled ? 'active' : ''}`}
            onClick={() => {
              if (voiceEnabled) window.speechSynthesis.cancel();
              setVoiceEnabled(!voiceEnabled);
            }}
          >
            {voiceEnabled ? '🔊 Audio Guidance: ACTIVE' : '🔇 Audio Guidance: MUTED'}
          </button>
        </div>
      </header>

      {!report ? (
        <div className="hero-section">
          <div className="hero-text">
            <h2>Automated Legal Risk Intelligence</h2>
            <p>Upload enterprise agreements or vendor contracts to evaluate liabilities, detect unmitigated clauses, and generate real-time action recommendations.</p>
          </div>
          <div className="upload-wrapper">
            <div
              className={`drop-zone ${isDragging ? 'dragging' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files[0]) handleFileSelect(e.dataTransfer.files[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input type="file" ref={fileInputRef} hidden accept=".pdf,.docx,.txt" onChange={(e) => handleFileSelect(e.target.files[0])} />
              <div className="drop-icon-glow">📜</div>
              <p className="drop-text">{file ? file.name : 'Drag & Drop Legal Document Here'}</p>
              <p className="drop-subtext">Supports high-density .PDF, .DOCX, and .TXT contracts</p>
            </div>
            {file && (
              <div className="action-row">
                <button className="analyze-btn" onClick={handleAnalyze} disabled={loading}>
                  {loading ? <span className="spinner-text"><span className="spinner"></span> Processing...</span> : 'Run Risk Analysis ⚡'}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="dashboard-grid">
          <div className="panel document-panel">
            <div className="panel-header">
              <span className="panel-title">📄 Interactive Document Reader</span>
              <button className="reset-btn" onClick={handleReset}>🔄 Audit New File</button>
            </div>
            <div className="document-body">
              {report.paragraphs.map((text, idx) => {
                const flag = report.flagged_clauses.find((f) => f.paragraph_index === idx);
                const className = `para-card ${flag ? (flag.severity === 'HIGH' ? 'high-risk' : 'medium-risk') : ''} ${activePara === idx ? 'selected' : ''}`;
                return (
                  <div id={`para-${idx}`} key={idx} className={className}>
                    <div className="para-header-line">
                      <span className="para-num">SECTION #{idx + 1}</span>
                      {flag && <span className={`severity-tag ${flag.severity.toLowerCase()}`}>⚠️ {flag.clause_type} ({flag.severity})</span>}
                    </div>
                    <p className="para-text">{text}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel audit-panel">
            <div className="panel-header">
              <span className="panel-title">📊 Executive Audit Dashboard</span>
              <span className="model-status-chip">
                {report.ml_model_loaded ? '🧠 CUAD ML Active' : '📏 Rule-Based Fallback'}
              </span>
            </div>
            <div className="risk-summary-card">
              <div className="risk-summary-header">OVERALL CONTRACT RATING</div>
              <div className={`risk-badge-large ${report.overall_risk_score.replace(' ', '-').toLowerCase()}`}>{report.overall_risk_score}</div>
              <div className="risk-bar-container">
                <div className="risk-bar-label">Risk Proportions</div>
                <div className="risk-bar">
                  <div className="bar-segment high" style={{ width: `${(highCount / (report.total_paragraphs || 1)) * 100}%` }}></div>
                  <div className="bar-segment med" style={{ width: `${(medCount / (report.total_paragraphs || 1)) * 100}%` }}></div>
                  <div className="bar-segment safe" style={{ width: `${(safeCount / (report.total_paragraphs || 1)) * 100}%` }}></div>
                </div>
              </div>
              <div className="metrics-grid">
                <div className="metric-box"><span className="metric-val">{report.total_paragraphs}</span><span className="metric-lbl">Total Clauses</span></div>
                <div className="metric-box high"><span className="metric-val">{highCount}</span><span className="metric-lbl">Critical Risks</span></div>
                <div className="metric-box med"><span className="metric-val">{medCount}</span><span className="metric-lbl">Medium Risks</span></div>
              </div>
            </div>

            <div className="search-filter-box">
              <input type="text" placeholder="🔍 Search flagged issues or source..." className="search-input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
              <div className="filters-bar">
                <button className={`filter-chip ${filter === 'ALL' ? 'active' : ''}`} onClick={() => setFilter('ALL')}>All ({totalFlags})</button>
                <button className={`filter-chip high ${filter === 'HIGH' ? 'active' : ''}`} onClick={() => setFilter('HIGH')}>High ({highCount})</button>
                <button className={`filter-chip med ${filter === 'MEDIUM' ? 'active' : ''}`} onClick={() => setFilter('MEDIUM')}>Medium ({medCount})</button>
              </div>
            </div>

            {report.missing_clauses?.length > 0 && (
              <div className="missing-alert-box">
                <div className="missing-title">🚨 Omitted Standard Protective Provisions:</div>
                <div className="missing-tags">
                  {report.missing_clauses.map((m, i) => <span key={i} className="missing-tag">• Missing {m} Clause</span>)}
                </div>
              </div>
            )}

            <div className="findings-list">
              {filteredFlags?.map((flag, i) => (
                <div
                  key={i}
                  className={`flag-card ${flag.severity.toLowerCase()} ${speakingIdx === flag.paragraph_index ? 'speaking-active' : ''}`}
                  onClick={() => scrollToParagraph(flag.paragraph_index, `${flag.clause_type} Risk: ${flag.reason}. Action required: ${flag.recommended_action}`)}
                >
                  <div className="flag-header">
                    <span className="flag-title">{flag.clause_type}</span>
                    <span className={`severity-tag ${flag.severity.toLowerCase()}`}>{flag.severity} RISK</span>
                  </div>
                  <div className="flag-meta-row">
                    {flag.source && <span className="source-badge">{flag.source}</span>}
                    <span className="confidence-pill">
                      {typeof flag.confidence === 'number'
                        ? `Confidence: ${Math.round(flag.confidence * 100)}%`
                        : 'Rule Match'}
                    </span>
                  </div>
                  <div className="flag-reason"><strong>Identified Exposure:</strong> {flag.reason}</div>
                  <div className="recommendation-box"><strong>💡 Recommended Legal Action:</strong> {flag.recommended_action}</div>
                  <div className="flag-actions">
                    <span className="jump-link">Target Section #{flag.paragraph_index + 1} 🎯</span>
                    <button className="speech-btn" onClick={(e) => { e.stopPropagation(); speak(`${flag.clause_type}: ${flag.reason}`, flag.paragraph_index); }}>
                      {speakingIdx === flag.paragraph_index ? '🔊 Speaking...' : '🎙️ Audio Summary'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="chatbot-wrapper">
        {!chatOpen ? (
          <button className="chat-toggle-btn" onClick={() => setChatOpen(true)}>🤖 Ask LexGuard Assistant</button>
        ) : (
          <div className="chat-window sidebar-layout">
            <div className="chat-sidebar">
              <button className="new-chat-btn" onClick={handleNewChat}>+ New Chat</button>
              <div className="history-list">
                {sessions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setActiveSessionId(s.id)}
                    className={`session-btn ${s.id === activeSessionId ? 'active' : ''}`}
                  >
                    💬 {s.title}
                  </button>
                ))}
              </div>
            </div>

            <div className="chat-main">
              <div className="chat-header">
                <span className="chat-header-title">🤖 LexGuard AI Advisory</span>
                <button className="close-chat-btn" onClick={() => setChatOpen(false)}>✕</button>
              </div>
              <div className="chat-body">
                {activeSession.messages.map((msg, idx) => (
                  <div key={idx} className={`chat-bubble ${msg.role === 'user' ? 'user' : 'ai'}`}>
                    {msg.content}
                  </div>
                ))}
                {chatLoading && <div className="chat-bubble ai thinking">Evaluating legal query...</div>}
                <div ref={chatEndRef} />
              </div>
              <form className="chat-footer" onSubmit={handleSendChat}>
                <input
                  type="text"
                  placeholder="Ask about contract strategy, liability caps..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button type="submit" disabled={chatLoading}>Send</button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
