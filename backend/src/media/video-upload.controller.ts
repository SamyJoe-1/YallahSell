import { Controller, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { MediaResolver, type UploadedMediaModel } from './media.resolver';

/**
 * Product/landing videos (50MB), as a raw body rather than base64 over GraphQL.
 * No body parser matches `video/*`, so the request is still an unread stream
 * here: auth runs first and the file goes to disk without being buffered.
 */
@Controller('media')
@UseGuards(HttpAuthGuard)
export class VideoUploadController {
  constructor(private readonly media: MediaResolver) {}

  @Post('video')
  upload(
    @Req() req: AuthedRequest,
    @Query('folder') folder?: string,
    @Query('name') name?: string,
  ): Promise<UploadedMediaModel> {
    return this.media.storeVideo(req, folder ?? '', name ?? 'video');
  }
}
