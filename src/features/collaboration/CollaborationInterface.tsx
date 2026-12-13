'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, Grid,
  IconButton, LinearProgress, Link, Paper, Stack, TextField, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SendIcon from '@mui/icons-material/Send';
import ThumbUpIcon from '@mui/icons-material/ThumbUp';
import ThumbDownIcon from '@mui/icons-material/ThumbDown';
import type { ChatDevice, ChatEvent, GenerateRequest } from './chatProtocol';
import { MAX_QUESTION, MODEL, MODEL_DOWNLOAD_MB, MODEL_EXAMPLE, browserChatReference, browserSources, browserTopics, type ChatTurn } from './browserChatKnowledge';

type Feedback = 'positive' | 'negative';
type Message = ChatTurn & { feedback?: Feedback; source?: 'reference' };
type Session = { id: number; messages: Message[] };
type Status =
  | { phase: 'idle'; device?: ChatDevice }
  | { phase: 'starting' }
  | { phase: 'loading'; device: ChatDevice; fallback: boolean; percent?: number }
  | { phase: 'generating'; device: ChatDevice; partial: string }
  | { phase: 'error'; text: string };

const deviceLabel = { webgpu: 'WebGPU', wasm: 'WASM (CPU)' };
const RUN_TIMEOUT_MS = 6 * 60 * 1000;

export default function CollaborationInterface() {
  const [sessions, setSessions] = useState<Session[]>([{ id: 1, messages: [] }]);
  const [activeId, setActiveId] = useState(1);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<Status>({ phase: 'idle' });
  const worker = useRef<Worker | null>(null);
  const pending = useRef<{ id: number; session: number; timeout: number } | null>(null);
  const nextRequest = useRef(0);
  const forceWasm = useRef(false);
  const transcript = useRef<HTMLDivElement>(null);
  const active = sessions.find(({ id }) => id === activeId)!;
  const busy = status.phase !== 'idle' && status.phase !== 'error';

  useEffect(() => () => {
    if (pending.current) window.clearTimeout(pending.current.timeout);
    pending.current = null;
    worker.current?.terminate();
    worker.current = null;
  }, []);

  useEffect(() => {
    const log = transcript.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [active.messages.length, activeId]);

  function finish() {
    const request = pending.current;
    if (request) window.clearTimeout(request.timeout);
    pending.current = null;
    return request;
  }

  function resetWorker() {
    worker.current?.terminate();
    worker.current = null;
  }

  function fail(text = 'The local model could not answer. Check your connection or free some memory, then retry. The reference below is still available.') {
    finish();
    resetWorker();
    setStatus({ phase: 'error', text });
  }

  function append(sessionId: number, message: Message) {
    setSessions((all) => all.map((session) => session.id !== sessionId
      ? session : { ...session, messages: [...session.messages, message] }));
  }

  function start(question: string, retry = false) {
    if (!question || pending.current) return;
    const history: ChatTurn[] = [];
    for (let i = 1; i < active.messages.length; i++) {
      if (active.messages[i].role === 'assistant' && active.messages[i - 1].role === 'user') {
        for (const { role, content } of active.messages.slice(i - 1, i + 1)) history.push({ role, content });
      }
    }
    const turns: ChatTurn[] = [...history.slice(-2), { role: 'user', content: question }];
    if (!retry) {
      append(activeId, { role: 'user', content: question });
      setInput('');
    }

    const reference = browserChatReference(question);
    if (reference) {
      append(activeId, { role: 'assistant', content: reference, source: 'reference' });
      setStatus((current) => current.phase === 'idle' ? current : { phase: 'idle' });
      return;
    }

    const id = ++nextRequest.current;
    setStatus({ phase: 'starting' });
    pending.current = {
      id,
      session: activeId,
      timeout: window.setTimeout(() => fail('The local model timed out. Try again on a faster connection or device.'), RUN_TIMEOUT_MS),
    };

    function run(fallback: boolean) {
      let attemptDevice: ChatDevice | undefined;
      function handleError() {
        if (attemptDevice === 'webgpu' && !forceWasm.current) {
          forceWasm.current = true;
          resetWorker();
          setStatus({ phase: 'loading', device: 'wasm', fallback: true });
          run(true);
        } else {
          fail();
        }
      }

      try {
        if (!worker.current) {
          worker.current = new Worker(new URL('./browserChat.worker.ts', import.meta.url), { type: 'module' });
        }
        const instance = worker.current;
        const isCurrent = () => worker.current === instance && pending.current?.id === id;
        instance.onerror = () => { if (isCurrent()) handleError(); };
        instance.onmessage = ({ data }: MessageEvent<ChatEvent>) => {
          const request = pending.current;
          if (!isCurrent() || !request || request.id !== data.id) return;
          switch (data.type) {
            case 'loading':
              attemptDevice = data.device;
              setStatus({ phase: 'loading', device: data.device, fallback });
              break;
            case 'progress':
              setStatus((current) => current.phase === 'loading' ? { ...current, percent: data.percent } : current);
              break;
            case 'generating':
              attemptDevice = data.device;
              setStatus({ phase: 'generating', device: data.device, partial: '' });
              break;
            case 'chunk':
              setStatus((current) => current.phase === 'generating'
                ? { ...current, partial: current.partial + data.text } : current);
              break;
            case 'answer':
              finish();
              append(request.session, { role: 'assistant', content: data.text });
              setStatus({ phase: 'idle', device: attemptDevice });
              break;
            case 'error':
              attemptDevice = data.device ?? attemptDevice;
              handleError();
              break;
          }
        };
        instance.postMessage({ id, turns, forceWasm: forceWasm.current } satisfies GenerateRequest);
      } catch {
        handleError();
      }
    }
    run(false);
  }

  function selectSession(id: number) {
    setActiveId(id);
    setInput('');
    setStatus((current) => current.phase === 'idle' ? current : { phase: 'idle' });
  }

  function newSession() {
    const id = sessions[0].id + 1;
    setSessions((all) => [{ id, messages: [] }, ...all]);
    selectSession(id);
  }

  function rate(index: number, feedback: Feedback) {
    setSessions((all) => all.map((session) => session.id !== activeId ? session : {
      ...session,
      messages: session.messages.map((message, i) => i !== index ? message : {
        ...message, feedback: message.feedback === feedback ? undefined : feedback,
      }),
    }));
  }

  const last = active.messages.at(-1);
  let announcement = '';
  if (status.phase === 'starting') announcement = 'Starting the on-device model…';
  if (status.phase === 'loading') {
    announcement = status.fallback
      ? 'WebGPU could not run the model. Switching to WASM…'
      : `Loading SmolLM2 on ${deviceLabel[status.device]}…`;
    if (status.percent !== undefined) announcement += ` Weights: ${status.percent}%.`;
  }
  if (status.phase === 'generating') announcement = `Writing an answer on ${deviceLabel[status.device]}…`;

  return (
    <Box>
      <Typography variant="h4" component="h1" gutterBottom>Human-AI Collaboration</Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
        See how a Hugging Face model runs on your device. Try asking about model downloads, WebGPU, or quantization.
      </Typography>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }} sx={{ minWidth: 0 }}>
          <Paper sx={{ p: 2 }}>
            <Stack direction={{ xs: 'row', md: 'column' }} spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Button variant="outlined" startIcon={<AddIcon />} disabled={busy} onClick={newSession}>
                New session
              </Button>
              {sessions.map(({ id, messages }) => (
                <Button key={id} variant={id === activeId ? 'contained' : 'text'}
                  aria-pressed={id === activeId} disabled={busy} onClick={() => selectSession(id)}>
                  Session {id} ({messages.length})
                </Button>
              ))}
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 9 }} sx={{ minWidth: 0 }}>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={2}>
              <Box>
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography component="h2" variant="h6">Hugging Face browser chat</Typography>
                  <Chip size="small" label={status.phase === 'idle' && status.device ? deviceLabel[status.device] : 'On-device chat'} />
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Your first model reply downloads about {MODEL_DOWNLOAD_MB} MB of weights. SmolLM2-135M runs here in your
                  browser with WebGPU or a WASM CPU fallback. Your questions stay on your device. On mobile data,
                  you can ask a reference question or read the guide below without downloading the model.
                </Typography>
              </Box>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {browserTopics.map(({ label, question }) => (
                    <Button key={label} size="small" variant="outlined" disabled={busy}
                      onClick={() => setInput(question)}>
                      {label}
                    </Button>
                  ))}
                <Button size="small" variant="outlined" color="secondary" disabled={busy}
                  onClick={() => setInput(MODEL_EXAMPLE)}>
                  Try the local model
                </Button>
              </Stack>
              <Stack role="log" aria-label="Chat messages" ref={transcript} spacing={1.5}
                sx={{ maxHeight: '55vh', overflow: 'auto', pr: 0.5 }}>
                {active.messages.map(({ role, content, feedback, source }, index) => (
                  <Box key={index} sx={{
                    bgcolor: role === 'user' ? 'primary.main' : 'action.hover',
                    color: role === 'user' ? 'primary.contrastText' : 'text.primary',
                    alignSelf: role === 'user' ? 'flex-end' : 'flex-start',
                    overflowWrap: 'anywhere', maxWidth: '95%', borderRadius: 2, px: 2, py: 1.5,
                  }}>
                    <Typography variant="caption" component="div" fontWeight={700}>
                      {role === 'user' ? 'You' : source === 'reference' ? 'CogArc reference · no model download' : 'SmolLM2-135M · generated locally'}
                    </Typography>
                    <Typography sx={{ whiteSpace: 'pre-wrap' }}>{content}</Typography>
                    {role === 'assistant' && (
                      <Box>
                        <IconButton size="small" aria-label="Helpful answer" aria-pressed={feedback === 'positive'}
                          onClick={() => rate(index, 'positive')} color={feedback === 'positive' ? 'primary' : 'default'}>
                          <ThumbUpIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" aria-label="Unhelpful answer" aria-pressed={feedback === 'negative'}
                          onClick={() => rate(index, 'negative')} color={feedback === 'negative' ? 'error' : 'default'}>
                          <ThumbDownIcon fontSize="small" />
                        </IconButton>
                      </Box>
                    )}
                  </Box>
                ))}
              </Stack>
              {status.phase === 'generating' && status.partial && (
                <Typography variant="body2" aria-hidden="true"
                  sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', p: 1.5, bgcolor: 'action.hover', borderRadius: 2 }}>
                  {status.partial}
                </Typography>
              )}
              <Box role="status" aria-live="polite">
                {busy && <Typography variant="body2">{announcement}</Typography>}
                {status.phase === 'loading' && <LinearProgress aria-label="Model download"
                  variant={status.percent === undefined ? 'indeterminate' : 'determinate'} value={status.percent} />}
              </Box>
              {status.phase === 'error' && (
                <Alert severity="warning" action={last?.role === 'user' && (
                  <Button color="inherit" size="small" onClick={() => start(last.content, true)}>Retry</Button>
                )}>{status.text}</Alert>
              )}
              <Stack component="form" direction={{ xs: 'column', sm: 'row' }} spacing={1}
                onSubmit={(event) => { event.preventDefault(); start(input.trim()); }}>
                <TextField label="Ask about on-device AI" fullWidth multiline maxRows={4} size="small"
                  value={input} onChange={(event) => setInput(event.target.value)}
                  slotProps={{ htmlInput: { maxLength: MAX_QUESTION } }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      start(input.trim());
                    }
                  }} />
                {busy ? (
                  <Button type="button" variant="outlined" onClick={() => fail('Stopped. You can retry this question when you’re ready.')}>
                    Stop
                  </Button>
                ) : (
                  <Button type="submit" variant="contained" disabled={!input.trim()} endIcon={<SendIcon />}>Send</Button>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary">
                Answers from this small model can be wrong. Use the reference to check how the demo works.
              </Typography>
            </Stack>
          </Paper>
          <Accordion disableGutters sx={{ mt: 2 }} variant="outlined">
            <AccordionSummary expandIcon={<ExpandMoreIcon />} id="browser-ai-reference" aria-controls="browser-ai-reference-details">
              Hugging Face integration reference
            </AccordionSummary>
            <AccordionDetails>
              <Stack spacing={1.5}>
                {browserTopics.map(({ label, notes }) => (
                  <Box key={label}>
                    <Typography variant="subtitle2" component="h3">{label}</Typography>
                    <Typography variant="body2">{notes}</Typography>
                  </Box>
                ))}
                <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {Object.values(browserSources).map(({ label, url }) => <Link key={url} href={url}>{label}</Link>)}
                  <Link href={`https://huggingface.co/${MODEL}`}>SmolLM2 model card</Link>
                </Stack>
              </Stack>
            </AccordionDetails>
          </Accordion>
        </Grid>
      </Grid>
    </Box>
  );
}
