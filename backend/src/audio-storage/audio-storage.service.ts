import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as path from 'path';

@Injectable()
export class AudioStorageService {
  private readonly logger = new Logger(AudioStorageService.name);
  private readonly baseDir: string;

  constructor(private readonly config: ConfigService) {
    this.baseDir = this.config.get<string>('AUDIO_STORAGE_DIR', './audio-storage');
  }

  private pathFor(evidenceId: string): string {
    return path.join(this.baseDir, `${evidenceId}.wav`);
  }

  /** Writes the WAV buffer to persistent storage. Creates the directory if needed. */
  async save(evidenceId: string, wav: Buffer): Promise<void> {
    await fs.mkdir(this.baseDir, { recursive: true });
    await fs.writeFile(this.pathFor(evidenceId), wav);
  }

  async read(evidenceId: string): Promise<Buffer> {
    return fs.readFile(this.pathFor(evidenceId));
  }

  async exists(evidenceId: string): Promise<boolean> {
    try {
      await fs.access(this.pathFor(evidenceId));
      return true;
    } catch {
      return false;
    }
  }

  /** Used by the cleanup sweep - deletes the file if present, never throws. */
  async delete(evidenceId: string): Promise<void> {
    try {
      await fs.unlink(this.pathFor(evidenceId));
    } catch (err) {
      // ENOENT is fine (already gone) - anything else just gets logged, a
      // stray file on disk is not worth failing the whole cleanup sweep over.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(`Could not delete audio file for ${evidenceId}: ${(err as Error).message}`);
      }
    }
  }
}
