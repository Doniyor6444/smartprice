import { Controller, Get, Param, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Locale } from '../../common/i18n';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { Lang } from '../../common/request-context';
import { openSse } from '../../common/sse';
import { JobService, toJobDto } from './job.service';

const POLL_MS = 500;
const MAX_STREAM_MS = 120_000;

@ApiTags('job')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('jobs')
export class JobController {
  constructor(private readonly jobs: JobService) {}

  @Get(':jobId')
  async get(@UserId() userId: string, @Lang() locale: Locale, @Param('jobId') jobId: string) {
    return toJobDto(await this.jobs.getOwned(userId, jobId), locale);
  }

  @Get(':jobId/stream')
  @ApiOperation({ summary: 'Server-sent events: `progress` until the job ends, then `done` or `failed`' })
  async stream(
    @UserId() userId: string,
    @Lang() locale: Locale,
    @Param('jobId') jobId: string,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    await this.jobs.getOwned(userId, jobId); // 404 before the stream opens
    const sse = openSse(request, reply);
    const deadline = Date.now() + MAX_STREAM_MS;
    let last = '';
    while (!sse.closed && Date.now() < deadline) {
      const dto = toJobDto(await this.jobs.getOwned(userId, jobId), locale);
      const snapshot = JSON.stringify(dto);
      const finished = dto.status === 'done' || dto.status === 'failed';
      if (snapshot !== last) sse.send(finished ? dto.status : 'progress', dto);
      last = snapshot;
      if (finished) break;
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    sse.end();
  }
}
