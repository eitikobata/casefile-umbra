import { Global, Module } from '@nestjs/common';
import { AudioStorageService } from './audio-storage.service';

@Global()
@Module({
  providers: [AudioStorageService],
  exports: [AudioStorageService],
})
export class AudioStorageModule {}
