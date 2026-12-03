import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { DominantEntity } from '@prisma/client';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { PrismaService } from '../../common/prisma.service';

const rowSchema = z.object({
  stir: z.string().regex(/^\d{9}$/),
  name: z.string().min(1),
  market: z.string().min(1),
  region: z.string().nullable().optional(),
  source: z.string().min(1),
});

/**
 * Registry of natural monopolies and entities with a dominant market position. Today it is loaded from
 * data/dominant-entities.json (mock rows); a real registry would replace `load` and nothing else.
 */
@Injectable()
export class RegistryService implements OnModuleInit {
  private readonly logger = new Logger(RegistryService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.load();
    } catch (error) {
      this.logger.error(`Registry of dominant entities was not loaded: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async load(): Promise<number> {
    const raw: unknown = JSON.parse(await readFile(join(this.config.DATA_DIR, 'dominant-entities.json'), 'utf8'));
    const rows = z.array(rowSchema).parse(raw);
    for (const row of rows) {
      const data = { name: row.name, market: row.market, region: row.region ?? null, source: row.source };
      await this.prisma.dominantEntity.upsert({ where: { stir: row.stir }, create: { stir: row.stir, ...data }, update: data });
    }
    return rows.length;
  }

  find(stir: string): Promise<DominantEntity | null> {
    return this.prisma.dominantEntity.findUnique({ where: { stir } });
  }

  list(): Promise<DominantEntity[]> {
    return this.prisma.dominantEntity.findMany({ orderBy: { stir: 'asc' } });
  }
}
