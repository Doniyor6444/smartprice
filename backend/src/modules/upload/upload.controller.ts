import { Controller, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../../common/errors';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { ProductService } from '../product/product.service';
import { UploadService } from './upload.service';

@ApiTags('upload')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('products/:id')
export class UploadController {
  constructor(
    private readonly uploads: UploadService,
    private readonly products: ProductService,
  ) {}

  @Post('upload')
  @HttpCode(202)
  @ApiOperation({ summary: 'Upload an expense file (xlsx, csv, pdf, jpg, png; up to 10 MB). Costs found in it become suggestions.' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  async upload(@UserId() userId: string, @Param('id') id: string, @Req() request: FastifyRequest) {
    await this.products.getOwned(userId, id);
    if (!request.isMultipart()) throw new AppError('FILE_REQUIRED', HttpStatus.BAD_REQUEST);
    const file = await request.file();
    if (!file) throw new AppError('FILE_REQUIRED', HttpStatus.BAD_REQUEST);
    const job = await this.uploads.accept(id, file.filename, await file.toBuffer());
    return { jobId: job.id, status: job.status };
  }
}
