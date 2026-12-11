import { useEffect, useId, useRef, useState } from 'react';
import { request } from '../services/api';
import { ErrorBanner, Icon, LifecycleTimeline, SeverityBadge, StatusBadge } from './ui';
import { browserSpeechConstructor, createBrowserRecognition } from '../services/browserSpeech';
import type { BrowserRecognition } from '../services/browserSpeech';

export type Language = 'en' | 'hi' | 'mr';

type NormalizedSymptom = {
  symptom: string;
  status: 'affirmed' | 'negated' | 'uncertain' | string;
};

type WorkerMachineMemory = {
  synthetic: boolean;
  machine: { id: string; name: string; type: string; location: string; status: string };
  maintenance_observations: { source_id: string; performed_at: string; symptoms: string }[];
  recurring_symptoms: { symptoms: string; count: number }[];
  related_incidents: { incident_id: string; status: string; created_at: string }[];
};

type SourceReference = {
  source_type: string;
  source_id: string;
  provenance: string;
  timestamp: string | null;
  title: string | null;
  synthetic: boolean;
};

type Draft = {
  session_id: string;
  draft_id: string | null;
  machine_id: string | null;
  detected_language: string;
  original_report: string;
  assistant_message: string;
  clarification_question: string | null;
  clarification_required: boolean;
  confirmation_required: boolean;
  similar_issue_notice: string | null;
  workflow_state?: string;
  normalized_symptoms: NormalizedSymptom[];
  machine_memory?: WorkerMachineMemory | null;
  source_references?: SourceReference[];
  proposed_action: { action: string; safety_notice: string } | null;
  tool_execution_summary: { tool: string; status: string; source_ids?: string[]; detail: string | null }[];
};

type VoiceResult = {
  transcript: string;
  provider: string;
  simulated: boolean;
  duration_seconds?: number;
};

type TurnEntry = {
  id: string;
  report: string;
  reply: string;
  language: string;
  clarification: boolean;
  timestamp: string;
};

export type ObservedProviderInfo = {
  voice?: string;
  chat?: string;
};

const LANGUAGE_OPTIONS: { code: Language; label: string; native: string; langAttr: string }[] = [
  { code: 'en', label: 'English', native: 'English', langAttr: 'en' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', langAttr: 'hi' },
  { code: 'mr', label: 'Marathi', native: 'मराठी', langAttr: 'mr' },
];

const SEVERITY_OPTIONS = [
  { value: 1, title: '1 · Minor', hint: 'Observation only' },
  { value: 2, title: '2 · Low', hint: 'Routine check' },
  { value: 3, title: '3 · Moderate', hint: 'Needs review' },
  { value: 4, title: '4 · High', hint: 'Urgent attention' },
  { value: 5, title: '5 · Critical', hint: 'Immediate stop/review' },
];

const SAMPLE_PROMPTS: { label: string; lang: Language; text: string }[] = [
  { label: 'M1 overheating (EN)', lang: 'en', text: 'Motor m1 is overheating and vibrating heavily since morning.' },
  { label: 'M1 noise (HI)', lang: 'hi', text: 'मोटर m1 में बहुत आवाज़ और कंपन हो रहा है।' },
  { label: 'Clarify/Negation (MR)', lang: 'mr', text: 'm1 मध्ये कंपन आहे पण धूर नाही.' },
];

function wav(samples: Float32Array[], rate: number): Blob {
  const length = samples.reduce((total, chunk) => total + chunk.length, 0);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) =>
    [...text].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  write(0, 'RIFF');
  view.setUint32(4, 36 + length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, length * 2, true);
  let offset = 44;
  samples.forEach((chunk) =>
    chunk.forEach((sample) => {
      const value = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, value < 0 ? value * 32768 : value * 32767, true);
      offset += 2;
    }),
  );
  return new Blob([buffer], { type: 'audio/wav' });
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function Assistant({ onProviderObserved }: { onProviderObserved?: (info: ObservedProviderInfo) => void }) {
  const [language, setLanguage] = useState<Language>('en');
  const [recording, setRecording] = useState(false);
  const [browserListening, setBrowserListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [bands, setBands] = useState<number[]>(() => Array(12).fill(4));
  const [audio, setAudio] = useState<Blob | null>(null);
  const [transcript, setTranscript] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const [status, setStatus] = useState('Ready for typed or synthetic voice reporting.');
  const [error, setError] = useState<unknown>(null);
  const [busyAction, setBusyAction] = useState<'transcribe' | 'chat' | 'confirm' | null>(null);
  const [synthetic, setSynthetic] = useState(false);
  const [severity, setSeverity] = useState(3);
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const [history, setHistory] = useState<TurnEntry[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [voiceNotice, setVoiceNotice] = useState('Voice provider not yet checked. Microphone audio is processed only on explicit Transcribe.');
  const [voiceMeta, setVoiceMeta] = useState<{ provider: string; simulated: boolean; duration?: number } | null>(null);

  const resources = useRef<{
    stream: MediaStream;
    context: AudioContext;
    node: ScriptProcessorNode;
    source: MediaStreamAudioSourceNode;
    timer: number;
  } | null>(null);
  const chunks = useRef<Float32Array[]>([]);
  const browserRecognition = useRef<BrowserRecognition | null>(null);
  const browserTimer = useRef<number | null>(null);
  const generation = useRef(0);
  const idempotencyKey = useRef<string | null>(null);
  const reportInputRef = useRef<HTMLTextAreaElement | null>(null);

  const voiceTitleId = useId();
  const reportTitleId = useId();
  const draftTitleId = useId();
  const transcriptFieldId = useId();
  const transcriptHintId = useId();

  function release() {
    const active = resources.current;
    if (!active) return;
    window.clearTimeout(active.timer);
    active.node.onaudioprocess = null;
    active.node.disconnect();
    active.source.disconnect();
    active.stream.getTracks().forEach((track) => track.stop());
    void active.context.close();
    resources.current = null;
  }

  useEffect(() => {
    return () => {
      generation.current++;
      release();
      if (browserTimer.current !== null) window.clearTimeout(browserTimer.current);
      const recognition = browserRecognition.current;
      browserRecognition.current = null;
      if (recognition) {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  async function startRecording() {
    if (!synthetic) {
      setError(new Error('Confirm the synthetic demo checkbox before starting local microphone capture.'));
      return;
    }
    setError(null);
    setAudio(null);
    setDraft(null);
    setIncidentId(null);
    const current = ++generation.current;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      setStatus('Requesting microphone permission…');
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
      if (current !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      context = new AudioContext();
      if (context.sampleRate < 8000 || context.sampleRate > 48000) {
        throw new Error("This device's audio sample rate is outside the supported 8–48 kHz range.");
      }
      await context.resume();
      if (current !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        void context.close();
        return;
      }
      const source = context.createMediaStreamSource(stream);
      const node = context.createScriptProcessor(4096, 1, 1);
      chunks.current = [];
      node.onaudioprocess = (event) => {
        const frame = event.inputBuffer.getChannelData(0);
        chunks.current.push(new Float32Array(frame));
        let sumSquares = 0;
        const segmentSize = Math.max(1, Math.floor(frame.length / 12));
        const nextBands: number[] = [];
        for (let b = 0; b < 12; b++) {
          let segSum = 0;
          const startIdx = b * segmentSize;
          const endIdx = Math.min(frame.length, startIdx + segmentSize);
          for (let i = startIdx; i < endIdx; i++) {
            const v = frame[i];
            sumSquares += v * v;
            segSum += v * v;
          }
          const segRms = Math.sqrt(segSum / Math.max(1, endIdx - startIdx));
          nextBands.push(Math.max(6, Math.min(100, Math.round(segRms * 520))));
        }
        const rms = Math.sqrt(sumSquares / frame.length);
        setLevel(Math.min(100, Math.round(rms * 450)));
        setBands(nextBands);
      };
      source.connect(node);
      node.connect(context.destination);
      const timer = window.setTimeout(() => stopRecording(), 29000);
      resources.current = { stream, context, node, source, timer };
      setSeconds(0);
      setRecording(true);
      setStatus('Recording locally in browser memory. Stop when finished (max 29s).');
    } catch (err) {
      stream?.getTracks().forEach((track) => track.stop());
      if (context && context.state !== 'closed') void context.close();
      setError(err instanceof Error ? err : new Error('Microphone unavailable.'));
      setStatus('Microphone unavailable. Typed reporting remains available.');
    }
  }

  function stopRecording() {
    generation.current++;
    const active = resources.current;
    if (active && chunks.current.length) {
      setAudio(wav(chunks.current, active.context.sampleRate));
    }
    release();
    chunks.current = [];
    setLevel(0);
    setBands(Array(12).fill(4));
    setRecording(false);
    setStatus(active ? 'Recording captured in memory. Select Transcribe recording or edit text directly.' : 'Recording cancelled.');
  }

  async function transcribe() {
    if (!audio || !synthetic || busyAction) return;
    setBusyAction('transcribe');
    setError(null);
    setStatus('Sending synthetic WAV clip to configured voice provider…');
    try {
      const result = await request<VoiceResult>(`/voice/transcribe?language=${language}`, 'demo-worker', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav', 'X-Synthetic-Demo': 'true' },
        body: audio,
      }, 180000);
      setTranscript(result.transcript);
      setDraft(null);
      setAudio(null);
      setVoiceMeta({ provider: result.provider, simulated: result.simulated, duration: result.duration_seconds });
      const label = result.simulated
        ? `Mock voice (${result.provider}): simulated output, not live speech recognition`
        : `Voice provider (${result.provider})`;
      setVoiceNotice(label);
      onProviderObserved?.({ voice: result.simulated ? `Mock (${result.provider})` : result.provider });
      setStatus(
        result.simulated
          ? 'Simulated transcript returned by mock provider. Review or edit before preparing a draft.'
          : `Transcript returned by ${result.provider}. Review and edit before preparing a draft.`,
      );
      reportInputRef.current?.focus();
    } catch (err) {
      setVoiceNotice('Voice provider unavailable or rejected request');
      onProviderObserved?.({ voice: 'Unavailable' });
      setError(err);
      setStatus('Voice transcription unavailable. Typed reporting remains available.');
    } finally {
      setBusyAction(null);
    }
  }

  function startBrowserSpeech() {
    if (!synthetic || recording || busyAction || browserRecognition.current) return;
    const Constructor = browserSpeechConstructor();
    if (!Constructor) {
      setError(new Error('Browser speech recognition is not supported here. Use typed input or recorded audio.'));
      return;
    }
    setError(null);
    setVoiceMeta(null);
    setBrowserListening(true);
    setStatus('Requesting browser microphone permission for speech recognition…');
    setVoiceNotice('Browser speech recognition: the browser may send audio to its speech service.');
    let received = false;
    let failed = false;
    let recognized = '';
    const recognition = createBrowserRecognition(Constructor, language, {
      result: (text) => {
        received = true;
        recognized = `${recognized} ${text}`.trim();
        setTranscript(recognized);
        setAudio(null);
        setDraft(null);
        setIncidentId(null);
        setVoiceMeta({ provider: 'browser speech recognition', simulated: false });
        onProviderObserved?.({ voice: 'Browser speech recognition' });
        setStatus('Browser transcript received. Review and edit it before preparing a draft.');
      },
      error: (message) => {
        failed = true;
        setError(new Error(message));
        setStatus('Browser speech recognition unavailable. Typed reporting remains available.');
      },
      end: () => {
        if (browserTimer.current !== null) window.clearTimeout(browserTimer.current);
        browserTimer.current = null;
        browserRecognition.current = null;
        setBrowserListening(false);
        if (!received && !failed) setStatus('No browser transcript returned. Try again or type the report.');
      },
    });
    browserRecognition.current = recognition;
    try {
      recognition.start(); // Invoked only from a user click; the browser requests microphone permission.
      browserTimer.current = window.setTimeout(() => recognition.stop(), 29000);
    } catch {
      browserRecognition.current = null;
      setBrowserListening(false);
      setError(new Error('Could not start browser speech recognition. Check browser and microphone access.'));
      setStatus('Browser speech recognition unavailable. Typed reporting remains available.');
    }
  }

  async function processReport(turnType: 'auto' | 'correction' = 'auto') {
    if (!transcript.trim() || busyAction) return;
    setBusyAction('chat');
    setError(null);
    setStatus('Evaluating report and retrieving authorized machine context…');
    setIncidentId(null);
    try {
      const result = await request<Draft>('/agent/chat', 'demo-worker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: transcript,
          session_id: session,
          language,
          turn_type: turnType,
        }),
      });
      setDraft(result);
      setSession(result.session_id);
      idempotencyKey.current = null;
      const modelEntry = result.tool_execution_summary.find((item) => item.tool === 'model_extraction');
      if (modelEntry) {
        const chatLabel =
          modelEntry.detail?.toLowerCase().includes('deterministic') || modelEntry.status === 'unavailable'
            ? `Deterministic / local rules (${modelEntry.detail ?? modelEntry.status})`
            : `${modelEntry.status}${modelEntry.detail ? ` (${modelEntry.detail})` : ''}`;
        onProviderObserved?.({ chat: chatLabel });
      }
      setHistory((previous) => [
        ...previous,
        {
          id: `${Date.now()}-${previous.length}`,
          report: transcript,
          reply: result.clarification_question ?? result.assistant_message,
          language: result.detected_language || language,
          clarification: result.clarification_required,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      setStatus(
        result.clarification_required
          ? 'Clarification required: answer the follow-up question below to identify the machine.'
          : 'Structured draft ready for explicit human confirmation. No incident has been created yet.',
      );
    } catch (err) {
      setError(err);
      setStatus('Could not prepare incident draft. Your text remains intact.');
    } finally {
      setBusyAction(null);
    }
  }

  async function confirmIncident() {
    if (!draft?.draft_id || busyAction) return;
    setBusyAction('confirm');
    setError(null);
    idempotencyKey.current ??= crypto.randomUUID();
    setStatus('Submitting confirmed incident to backend…');
    try {
      const result = await request<{ incident_id: string }>('/agent/confirm-incident', 'demo-worker', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey.current,
        },
        body: JSON.stringify({
          session_id: draft.session_id,
          draft_id: draft.draft_id,
          severity,
        }),
      });
      setIncidentId(result.incident_id);
      setStatus(`Incident ${result.incident_id} persisted. Routed for human supervisor review.`);
    } catch (err) {
      setError(err);
      setStatus('Incident confirmation failed. Review the error above and retry.');
    } finally {
      setBusyAction(null);
    }
  }

  function resetAssistant() {
    stopRecording();
    setAudio(null);
    setTranscript('');
    setDraft(null);
    setSession(null);
    setIncidentId(null);
    setHistory([]);
    setError(null);
    setVoiceMeta(null);
    idempotencyKey.current = null;
    setStatus('Cleared session. Ready for a new report.');
  }

  const busy = busyAction !== null || browserListening;
  const modelSummary = draft?.tool_execution_summary.find((item) => item.tool === 'model_extraction');
  const duplicateChecked = draft?.tool_execution_summary.some(
    (item) => item.tool === 'search_related_incidents' && item.status === 'success',
  );
  const canCorrect = Boolean(draft && session && draft.original_report);

  return (
    <div className="assistant-workspace">
      <div className="assistant-grid">
        {/* Left column: Voice Capture + Transcript & Conversation */}
        <div className="assistant-col">
          <section className="panel voice-capture-panel" aria-labelledby={voiceTitleId}>
            <div className="panel-heading">
              <div>
                <span className="eyebrow">STEP 01 · CAPTURE &amp; LANGUAGE</span>
                <h2 id={voiceTitleId}>Report an equipment issue</h2>
              </div>
              <span className="badge badge-teal">Synthetic demo</span>
            </div>

            <div className="provider-note">
              <div>
                <strong>Optional browser speech recognition</strong>
                <p>Requires microphone permission. Your browser may send audio to an external speech service. Use synthetic speech only; language availability and accuracy vary.</p>
                <button type="button" className="btn-secondary" onClick={browserListening ? () => browserRecognition.current?.stop() : startBrowserSpeech} disabled={recording || Boolean(busyAction) || !synthetic}>
                  {browserListening ? 'Stop browser recognition' : 'Start browser recognition'}
                </button>
              </div>
            </div>

            <fieldset className="lang-fieldset" disabled={recording || busy}>
              <legend>Reporting language (English, हिन्दी, मराठी)</legend>
              <div className="segmented-grid lang-grid">
                {LANGUAGE_OPTIONS.map((opt) => (
                  <label key={opt.code} className={`segment-option ${language === opt.code ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reporting-language"
                      value={opt.code}
                      checked={language === opt.code}
                      onChange={() => setLanguage(opt.code)}
                    />
                    <span className="segment-primary" lang={opt.langAttr}>
                      {opt.native}
                    </span>
                    <span className="segment-sub">{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="check consent-check">
              <input
                type="checkbox"
                checked={synthetic}
                onChange={(e) => setSynthetic(e.target.checked)}
                disabled={recording || busy}
              />
              <span>
                I confirm this recording contains <strong>synthetic demo speech only</strong> with no confidential or personal audio.
              </span>
            </label>

            <div className={`mic-stage ${recording ? 'is-recording' : ''}`}>
              <button
                type="button"
                className={`mic-hero-btn ${recording ? 'recording' : ''}`}
                onClick={recording ? stopRecording : () => void startRecording()}
                disabled={busy}
                aria-pressed={recording}
                aria-label={recording ? 'Stop recording audio' : 'Start microphone recording'}
              >
                <span className="mic-ring" aria-hidden="true" />
                <span className="mic-core" aria-hidden="true">
                  <Icon name={recording ? 'stop' : 'mic'} size={28} />
                </span>
              </button>

              <div className="mic-telemetry">
                <div className="mic-telemetry-head">
                  <strong className={recording ? 'text-danger' : ''}>
                    {recording ? 'Recording locally…' : audio ? 'Clip captured in browser memory' : 'Microphone idle'}
                  </strong>
                  <span className="mono timer-pill" aria-label="Recording duration">
                    {formatDuration(seconds)} / 00:29
                  </span>
                </div>

                <div
                  className="level-bars"
                  role="img"
                  aria-label={`Live microphone audio level ${level}%`}
                >
                  {bands.map((bar, idx) => (
                    <span
                      key={idx}
                      className={`level-bar ${recording && bar > 12 ? 'active' : ''}`}
                      style={{ height: `${recording ? bar : 8}%` }}
                    />
                  ))}
                </div>

                <div className="meter-meta">
                  <progress max={29} value={recording ? Math.min(29, seconds) : 0} aria-label="Recording time limit" />
                  <span className="mono">{level}% RMS</span>
                </div>
              </div>
            </div>

            <div className="controls">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void transcribe()}
                disabled={!audio || recording || busy || !synthetic}
              >
                <Icon name="doc" size={16} />
                <span>{busyAction === 'transcribe' ? 'Transcribing…' : 'Transcribe recording'}</span>
              </button>
              {audio && !recording && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setAudio(null);
                    setStatus('Discarded unsubmitted local audio clip.');
                  }}
                  disabled={busy}
                >
                  Discard clip
                </button>
              )}
            </div>

            <div className="provider-note">
              <Icon name="shield" size={15} />
              <div>
                <strong>{voiceNotice}</strong>
                {voiceMeta && (
                  <p>
                    Provider: <span className="mono">{voiceMeta.provider}</span> ·{' '}
                    {voiceMeta.simulated ? 'Simulated canned transcript (not speech recognition)' : 'Recognition result; review before use'}
                    {typeof voiceMeta.duration === 'number' ? ` · ${voiceMeta.duration}s` : ''}
                  </p>
                )}
                {!voiceMeta && (
                  <p>
                    The app does not save recorded audio on disk. The browser speech service has its own processing and retention policies. Typed fallback is available below.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="panel" aria-labelledby={reportTitleId}>
            <div className="panel-heading">
              <div>
                <span className="eyebrow">STEP 02 · REVIEW &amp; TYPED FALLBACK</span>
                <h2 id={reportTitleId}>Editable transcript &amp; report text</h2>
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={resetAssistant} disabled={busy}>
                <Icon name="refresh" size={14} />
                <span>New report</span>
              </button>
            </div>

            <div className="sample-strip" aria-label="Synthetic sample phrases">
              <span className="subtle">Synthetic test phrases:</span>
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  className="chip-btn"
                  disabled={busy || recording}
                  onClick={() => {
                    setLanguage(sample.lang);
                    setTranscript(sample.text);
                    setDraft(null);
                    setIncidentId(null);
                    reportInputRef.current?.focus();
                  }}
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <div className="field-group">
              <label htmlFor={transcriptFieldId}>Transcript or typed incident description</label>
              <p id={transcriptHintId} className="hint">
                Include the machine ID (e.g. m1, m2) and observed symptoms, or answer a clarification question here. Supports English, हिन्दी, and मराठी.
              </p>
              <textarea
                ref={reportInputRef}
                disabled={browserListening}
                id={transcriptFieldId}
                aria-describedby={transcriptHintId}
                rows={4}
                lang={language}
                value={transcript}
                onChange={(e) => {
                  setTranscript(e.target.value);
                  if (incidentId) setIncidentId(null);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && transcript.trim() && !busy && !recording) {
                    e.preventDefault();
                    void processReport('auto');
                  }
                }}
                placeholder="Describe the machine and symptoms noticed (e.g., Motor m1 is overheating and vibrating)…"
              />
            </div>

            <div className="controls">
              <button
                type="button"
                className="btn-primary"
                disabled={busy || recording || !transcript.trim()}
                onClick={() => void processReport('auto')}
              >
                <Icon name="send" size={16} />
                <span>
                  {busyAction === 'chat'
                    ? 'Preparing draft…'
                    : draft?.clarification_required
                      ? 'Send clarification'
                      : 'Prepare draft'}
                </span>
              </button>
              {canCorrect && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy || recording || !transcript.trim()}
                  onClick={() => void processReport('correction')}
                >
                  Send as correction
                </button>
              )}
            </div>
          </section>

          {history.length > 0 && (
            <section className="panel" aria-label="Conversation history">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">SESSION LOG</span>
                  <h2>Conversation history</h2>
                </div>
                <span className="badge">{history.length} turn{history.length === 1 ? '' : 's'}</span>
              </div>
              <div className="chat-feed">
                {history.map((turn) => (
                  <div className="chat-turn" key={turn.id}>
                    <div className="chat-bubble user">
                      <div className="chat-meta">
                        <strong>You (demo-worker)</strong>
                        <span>{turn.timestamp} · {turn.language.toUpperCase()}</span>
                      </div>
                      <p lang={turn.language === 'hi' || turn.language === 'mr' ? turn.language : undefined}>{turn.report}</p>
                    </div>
                    <div className={`chat-bubble assistant ${turn.clarification ? 'is-clarification' : ''}`}>
                      <div className="chat-meta">
                        <strong>FactoryVoice Assistant</strong>
                        <span>{turn.clarification ? 'Clarification needed' : 'Structured draft'}</span>
                      </div>
                      <p lang={language}>{turn.reply}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right column: Structured Incident Draft + Explicit Confirmation */}
        <div className="assistant-col">
          <section className="panel draft-panel" aria-labelledby={draftTitleId}>
            <div className="panel-heading">
              <div>
                <span className="eyebrow">STEP 03 · STRUCTURED DRAFT &amp; CONFIRMATION</span>
                <h2 id={draftTitleId}>Incident draft</h2>
              </div>
              {draft?.workflow_state && <StatusBadge value={incidentId ? 'reported' : draft.workflow_state} />}
            </div>

            {!draft ? (
              <div className="draft-placeholder">
                <Icon name="shield" size={24} />
                <strong>No incident created yet</strong>
                <p>
                  Enter or transcribe a synthetic report and select <strong>Prepare draft</strong>. FactoryVoice AI will identify the machine, normalize affirmed/negated symptoms, check for active duplicates, and wait for your explicit confirmation.
                </p>
              </div>
            ) : (
              <div className="draft-content">
                <p className="assistant-reply" lang={language}>
                  {draft.assistant_message}
                </p>

                {draft.clarification_required && draft.clarification_question && (
                  <div className="alert-banner tone-warn" role="status">
                    <div className="alert-icon" aria-hidden="true">
                      <Icon name="alert" size={18} />
                    </div>
                    <div className="alert-body">
                      <strong>Clarification needed</strong>
                      <p lang={language}>{draft.clarification_question}</p>
                    </div>
                  </div>
                )}

                {draft.similar_issue_notice && (
                  <div className="alert-banner tone-warn" role="status">
                    <div className="alert-icon" aria-hidden="true">
                      <Icon name="radar" size={18} />
                    </div>
                    <div className="alert-body">
                      <strong>Potential duplicate detected</strong>
                      <p>{draft.similar_issue_notice}</p>
                    </div>
                  </div>
                )}

                {!draft.similar_issue_notice && duplicateChecked && (
                  <div className="inline-note tone-info">
                    <Icon name="radar" size={15} />
                    <span>Duplicate radar: No active duplicate detected for this machine.</span>
                  </div>
                )}

                <div className="draft-facts">
                  <div className="fact-card">
                    <span className="fact-label">Machine identification</span>
                    <strong className="mono">
                      {draft.machine_id ? draft.machine_id.toUpperCase() : 'Not identified'}
                    </strong>
                    {draft.machine_memory?.machine && (
                      <span className="fact-sub">
                        {draft.machine_memory.machine.name} · {draft.machine_memory.machine.location}
                      </span>
                    )}
                  </div>
                  <div className="fact-card">
                    <span className="fact-label">Detected language</span>
                    <strong>{draft.detected_language.toUpperCase()}</strong>
                    <span className="fact-sub">
                      Extraction: {modelSummary?.detail ?? modelSummary?.status ?? 'local rules'}
                    </span>
                  </div>
                </div>

                <div className="draft-block">
                  <span className="fact-label">Original report (verbatim)</span>
                  <blockquote className="verbatim-quote" lang={language}>
                    {draft.original_report}
                  </blockquote>
                </div>

                <div className="draft-block">
                  <span className="fact-label">Normalized symptoms</span>
                  {draft.normalized_symptoms.length > 0 ? (
                    <ul className="symptom-chips" aria-label="Normalized symptom statuses">
                      {draft.normalized_symptoms.map((s) => {
                        const cls =
                          s.status === 'affirmed'
                            ? 'symptom-affirmed'
                            : s.status === 'negated'
                              ? 'symptom-negated'
                              : 'symptom-uncertain';
                        const symIcon = s.status === 'affirmed' ? '✓' : s.status === 'negated' ? '✕' : '?';
                        return (
                          <li key={`${s.symptom}-${s.status}`} className={`symptom-chip ${cls}`}>
                            <span aria-hidden="true">{symIcon}</span>
                            <span>{s.symptom.replaceAll('_', ' ')}</span>
                            <small>{s.status}</small>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="hint">No canonical symptoms matched; original report text will still be preserved on submission.</p>
                  )}
                </div>

                {draft.machine_memory && (
                  <div className="draft-block authorized-memory">
                    <span className="fact-label">Authorized machine observations (worker-scoped)</span>
                    <p className="hint">
                      Open incidents on {draft.machine_memory.machine.id.toUpperCase()}:{' '}
                      <strong>{draft.machine_memory.related_incidents.length}</strong> · Recurring:{' '}
                      {draft.machine_memory.recurring_symptoms.map((r) => `${r.symptoms} (${r.count})`).join(', ') || 'None recorded'}
                    </p>
                  </div>
                )}

                {draft.source_references && draft.source_references.length > 0 && (
                  <div className="draft-block">
                    <span className="fact-label">Retrieved source references ({draft.source_references.length})</span>
                    <ul className="source-ref-list">
                      {draft.source_references.map((ref) => (
                        <li key={`${ref.source_type}-${ref.source_id}`}>
                          <span className="chip mono">{ref.source_type}:{ref.source_id}</span>
                          <span className="hint">{ref.provenance}{ref.synthetic ? ' · synthetic' : ''}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {draft.tool_execution_summary.length > 0 && (
                  <div className="draft-block">
                    <span className="fact-label">Backend retrieval &amp; extraction checks</span>
                    <div className="meta-chips">
                      {draft.tool_execution_summary.map((tool) => (
                        <span key={tool.tool} className="chip mono">
                          {tool.tool}: {tool.status}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {draft.proposed_action && (
                  <div className="human-approval-box">
                    <Icon name="approval" size={18} />
                    <div>
                      <strong>Human approval required</strong>
                      <p>{draft.proposed_action.action}</p>
                      <small>{draft.proposed_action.safety_notice}</small>
                    </div>
                  </div>
                )}

                {draft.confirmation_required && !incidentId && (
                  <div className="confirm-panel">
                    <fieldset className="severity-fieldset" disabled={busy}>
                      <legend>Select severity before submitting (worker decision)</legend>
                      <div className="segmented-grid severity-grid">
                        {SEVERITY_OPTIONS.map((opt) => (
                          <label key={opt.value} className={`segment-option ${severity === opt.value ? 'selected' : ''}`}>
                            <input
                              type="radio"
                              name="incident-severity"
                              value={opt.value}
                              checked={severity === opt.value}
                              onChange={() => {
                                setSeverity(opt.value);
                                idempotencyKey.current = null;
                              }}
                            />
                            <span className="segment-primary">{opt.title}</span>
                            <span className="segment-sub">{opt.hint}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <div className="confirm-actions">
                      <SeverityBadge level={severity} />
                      <button
                        type="button"
                        className="btn-primary btn-lg"
                        disabled={busy}
                        onClick={() => void confirmIncident()}
                      >
                        <Icon name="check" size={18} />
                        <span>{busyAction === 'confirm' ? 'Submitting incident…' : 'Confirm and submit incident'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {incidentId && (
                  <>
                    <div className="alert-banner tone-good" role="status">
                      <div className="alert-icon" aria-hidden="true">
                        <Icon name="check" size={18} />
                      </div>
                      <div className="alert-body">
                        <strong>Incident confirmed and persisted</strong>
                        <p>
                          Incident ID: <code className="mono">{incidentId}</code> · Current status: <strong>Reported</strong> → Next: <strong>Supervisor review</strong>
                        </p>
                      </div>
                      <button type="button" className="btn-secondary btn-sm" onClick={resetAssistant}>
                        Report another
                      </button>
                    </div>
                    <LifecycleTimeline
                      title="Worker submission status"
                      steps={[
                        { key: 'reported', label: 'Reported', state: 'done', evidence: `Persisted (${incidentId})` },
                        { key: 'review', label: 'Supervisor review', state: 'current', evidence: 'Awaiting human review' },
                      ]}
                    />
                  </>
                )}
              </div>
            )}
          </section>

          <div className="status-strip" role="status" aria-live="polite">
            <span className="status-dot" aria-hidden="true" />
            <span>{status}</span>
          </div>
          <ErrorBanner error={error} />
        </div>
      </div>
    </div>
  );
}
