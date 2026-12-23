import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { writeFile, readFile, mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { dbg } from '@/lib/debug';
import {
  buildFallbackMidiFromMusicXml,
  cleanMuseScoreStderr,
  evaluateMuseScoreMidiOutput,
  sanitizeXmlForMidiExport,
  type MuseScoreMidiExit,
} from '@/lib/midi-export';
import { museScoreSpawnEnv, resolveMuseScoreCli } from '@/lib/musescore-cli';

const MUSESCORE_EXPORT_TIMEOUT_MS = Number.parseInt(process.env.MUSESCORE_MIDI_EXPORT_TIMEOUT_MS ?? '', 10) || 30000;

function midiResponse(data: Buffer, renderer: 'musescore' | 'internal-fallback') {
  const body = new Uint8Array(data.byteLength);
  body.set(data);
  return new NextResponse(body.buffer, {
    headers: {
      'Content-Type': 'audio/midi',
      'Content-Length': String(data.length),
      'X-Nex-Note-Midi-Renderer': renderer,
    },
  });
}

function runMuseScoreMidiExport(input: {
  musescoreCli: string;
  inputPath: string;
  outputMid: string;
  tmpDir: string;
}) {
  return new Promise<MuseScoreMidiExit>((resolve, reject) => {
    const exportStartedAt = Date.now();
    const proc = spawn(input.musescoreCli, [input.inputPath, '-o', input.outputMid, '-f'], {
      env: museScoreSpawnEnv(),
      cwd: input.tmpDir,
    });
    let stderr = '';
    let timedOut = false;
    // An own timer instead of spawn's `timeout`, so a timeout is told apart from a crash signal.
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGTERM');
    }, MUSESCORE_EXPORT_TIMEOUT_MS);
    proc.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    proc.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    proc.on('close', (code: number | null, signal: NodeJS.Signals | null) => {
      clearTimeout(timer);
      if (code === 0) {
        dbg.midi(`MuseScore export OK exit=${code} durationMs=${Date.now() - exportStartedAt}`);
        const cleanedStderr = cleanMuseScoreStderr(stderr);
        if (cleanedStderr) dbg.midi(`MuseScore export stderr: ${cleanedStderr}`);
      }
      resolve({ code, signal, stderr, timedOut, timeoutMs: MUSESCORE_EXPORT_TIMEOUT_MS });
    });
  });
}

export async function POST(req: NextRequest) {
  const { xml } = await req.json() as { xml: string };
  if (!xml) return NextResponse.json({ error: 'No XML provided' }, { status: 400 });

  // A folder of its own for each request: two in the same millisecond must not share their files.
  const tmpDir = await mkdtemp(join(/* turbopackIgnore: true */ tmpdir(), 'nex-note-midi-'));
  const inputPath = join(/* turbopackIgnore: true */ tmpDir, 'input.xml');
  const outputMid = join(/* turbopackIgnore: true */ tmpDir, 'output.mid');
  const startedAt = Date.now();

  try {
    const sanitized = sanitizeXmlForMidiExport(xml);
    dbg.midi(`export request xmlBytes=${Buffer.byteLength(xml, 'utf8')} sanitizedXmlBytes=${Buffer.byteLength(sanitized.xml, 'utf8')} tmpDir=${tmpDir}`);
    if (sanitized.renamedParts.length > 0 || sanitized.renamedInstruments.length > 0) {
      dbg.midi(`sanitized playback instruments parts=${JSON.stringify(sanitized.renamedParts)} instruments=${JSON.stringify(sanitized.renamedInstruments)}`);
    }
    if (sanitized.removedMalformedTieStarts > 0) {
      dbg.midi(`removed malformed tie starts count=${sanitized.removedMalformedTieStarts}`);
    }
    const metadataSummary = sanitized.strippedPlaybackMetadata;
    const metadataRemoved = Object.values(metadataSummary).some((count) => count > 0);
    if (metadataRemoved) {
      dbg.midi(`removed playback metadata ${JSON.stringify(metadataSummary)}`);
    }
    await writeFile(inputPath, sanitized.xml, 'utf-8');

    try {
      const musescoreCli = resolveMuseScoreCli();
      const exit = await runMuseScoreMidiExport({ musescoreCli, inputPath, outputMid, tmpDir });
      const written = await readFile(outputMid).catch(() => null);
      const outcome = evaluateMuseScoreMidiOutput(exit, written);
      if (!outcome.accepted) throw new Error(outcome.error);
      if (outcome.abnormalExit) {
        // Only the exit status: stderr can echo score content and is not logged here.
        dbg.warn('midi', `MuseScore ${outcome.abnormalExit} after writing a complete MIDI file; using that file`);
      }
      const midiData = Buffer.from(outcome.data);
      dbg.midi(`response midiBytes=${midiData.length} renderer=musescore totalMs=${Date.now() - startedAt}`);
      return midiResponse(midiData, 'musescore');
    } catch (museScoreErr) {
      dbg.warn('midi', 'MuseScore MIDI export failed; using internal fallback renderer:', museScoreErr);
      const fallback = buildFallbackMidiFromMusicXml(sanitized.xml);
      dbg.midi(`response midiBytes=${fallback.data.length} renderer=internal-fallback tracks=${fallback.trackCount} notes=${fallback.noteCount} totalMs=${Date.now() - startedAt}`);
      return midiResponse(Buffer.from(fallback.data), 'internal-fallback');
    }
  } catch (err) {
    dbg.error('midi', `export failed after ${Date.now() - startedAt}ms`, err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
