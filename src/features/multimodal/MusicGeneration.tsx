'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, LinearProgress, Link, Stack, TextField, Typography } from '@mui/material';
import {
  MUSIC_DOWNLOAD_MB, MUSIC_EXAMPLE, MUSIC_MAX_PROMPT, MUSIC_MODEL, type MusicEvent, type MusicRequest,
} from './musicGenConfig';

type Status =
  | { phase: 'idle' }
  | { phase: 'loading'; percent?: number }
  | { phase: 'generating' }
  | { phase: 'stopped' }
  | { phase: 'error'; text: string };

const TIME_LIMIT_MS = 6 * 60 * 1000;

export default function MusicGeneration() {
  const [prompt, setPrompt] = useState('');
  const [status, setStatus] = useState<Status>({ phase: 'idle' });
  const [clip, setClip] = useState<{ url: string; seconds: number } | null>(null);
  const worker = useRef<Worker | null>(null);
  const pending = useRef<{ id: number; timeout: number } | null>(null);
  const nextId = useRef(0);
  const busy = status.phase === 'loading' || status.phase === 'generating';
  const ready = status.phase === 'idle' && clip !== null;

  function clearPending() {
    if (pending.current) window.clearTimeout(pending.current.timeout);
    pending.current = null;
  }

  function close() {
    clearPending();
    worker.current?.terminate();
    worker.current = null;
  }

  useEffect(() => () => {
    if (pending.current) window.clearTimeout(pending.current.timeout);
    pending.current = null;
    worker.current?.terminate();
    worker.current = null;
  }, []);

  useEffect(() => {
    if (!clip) return;
    const url = clip.url;
    return () => URL.revokeObjectURL(url);
  }, [clip]);

  function fail(text = 'MusicGen could not finish. Check your connection or try again in a desktop browser with more available memory.') {
    close();
    setStatus({ phase: 'error', text });
  }

  function generate() {
    const text = prompt.trim();
    if (!text || pending.current) return;
    const id = ++nextId.current;
    const alreadyLoaded = Boolean(worker.current);
    setStatus({ phase: alreadyLoaded ? 'generating' : 'loading' });
    pending.current = {
      id,
      timeout: window.setTimeout(() => fail('MusicGen timed out. Try again on Wi-Fi or on a faster computer.'), TIME_LIMIT_MS),
    };

    try {
      if (!worker.current) {
        const instance = new Worker(new URL('./musicGen.worker.ts', import.meta.url), { type: 'module' });
        instance.onerror = () => { if (worker.current === instance && pending.current) fail(); };
        instance.onmessage = ({ data }: MessageEvent<MusicEvent>) => {
          if (worker.current !== instance || pending.current?.id !== data.id) return;
          switch (data.type) {
            case 'loading':
              setStatus({ phase: 'loading' });
              break;
            case 'progress':
              setStatus({ phase: 'loading', percent: data.percent });
              break;
            case 'generating':
              setStatus({ phase: 'generating' });
              break;
            case 'audio': {
              clearPending();
              const url = URL.createObjectURL(new Blob([data.wav], { type: 'audio/wav' }));
              setClip({ url, seconds: data.seconds });
              setStatus({ phase: 'idle' });
              break;
            }
            case 'error':
              fail();
              break;
          }
        };
        worker.current = instance;
      }
      worker.current.postMessage({ id, prompt: text } satisfies MusicRequest);
    } catch {
      fail();
    }
  }

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6" component="h2">Make music with MusicGen</Typography>
        <Typography variant="body2" color="text.secondary">
          Describe a sound or style to make a short instrumental clip, about two seconds long.
          MusicGen runs in your browser on the CPU. Your prompt and clip aren’t sent to a server.
        </Typography>
      </Box>
      <Alert severity="info">
        First generation downloads about {MUSIC_DOWNLOAD_MB} MB of model weights from Hugging Face.
        Wi-Fi and a desktop browser are recommended. Phones may be slow or run out of memory.
      </Alert>
      <Stack component="form" spacing={1.5} onSubmit={(event) => { event.preventDefault(); generate(); }}>
        <TextField fullWidth multiline minRows={2} maxRows={4} label="Describe your music"
          placeholder="e.g., Gentle piano with soft strings and no vocals"
          slotProps={{ htmlInput: { maxLength: MUSIC_MAX_PROMPT } }}
          value={prompt} onChange={(event) => setPrompt(event.target.value)} disabled={busy} />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <Button variant="outlined" onClick={() => setPrompt(MUSIC_EXAMPLE)} disabled={busy}>Use an example</Button>
          {busy ? (
            <Button variant="outlined" onClick={() => { close(); setStatus({ phase: 'stopped' }); }}>Stop</Button>
          ) : (
            <Button type="submit" variant="contained" disabled={!prompt.trim()}>
              {ready ? 'Generate another clip' : 'Download model and generate'}
            </Button>
          )}
        </Stack>
      </Stack>
      <Box role="status" aria-live="polite">
        {status.phase === 'loading' && (
          <>
            <Typography variant="body2">
              {status.percent === undefined ? 'Preparing the model…' :
                status.percent === 100 ? 'Model weights loaded. Preparing the audio engine…' :
                  `Downloading MusicGen weights: ${status.percent}%`}
            </Typography>
            <LinearProgress aria-label="MusicGen model download"
              variant={status.percent === undefined ? 'indeterminate' : 'determinate'} value={status.percent} />
          </>
        )}
        {status.phase === 'generating' && <Typography variant="body2">Generating music locally…</Typography>}
        {status.phase === 'stopped' && <Typography variant="body2">Stopped. You can start again when ready.</Typography>}
      </Box>
      {status.phase === 'error' && <Alert severity="warning">{status.text}</Alert>}
      {clip && (
        <Box>
          <Typography variant="subtitle2">Generated locally · {clip.seconds.toFixed(1)} seconds</Typography>
          <Box component="audio" src={clip.url} controls preload="metadata" aria-label="Generated music"
            sx={{ display: 'block', width: '100%', maxWidth: 560, my: 1 }} />
          <Link href={clip.url} download="cogarc-musicgen.wav">Download WAV</Link>
        </Box>
      )}
      <Typography variant="caption" color="text.secondary">
        Noncommercial learning demo. MusicGen by <Link href="https://huggingface.co/facebook/musicgen-small">Meta</Link>;
        {' '}quantized ONNX conversion by <Link href={`https://huggingface.co/${MUSIC_MODEL}`}>Xenova</Link>.
        {' '}Model weights: <Link href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</Link>.
      </Typography>
    </Stack>
  );
}
