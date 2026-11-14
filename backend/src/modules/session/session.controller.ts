import { Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { newId } from '../../common/ids';
import { Locale, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { Lang } from '../../common/request-context';

const EXAMPLES: Record<Locale, string[]> = {
  uz: ['Uy sharoitida tort', 'Erkaklar futbolkasi', 'Somsa'],
  'uz-Cyrl': ['Уй шароитида торт', 'Эркаклар футболкаси', 'Сомса'],
  ru: ['Домашний торт', 'Мужская футболка', 'Самса'],
};

@ApiTags('session')
@Controller('sessions')
export class SessionController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @ApiOperation({ summary: 'Start an anonymous session; send the returned id as X-Session-Id afterwards' })
  async create(@Lang() locale: Locale) {
    const session = await this.prisma.session.create({ data: { id: newId('ses') } });
    return { sessionId: session.id, greeting: t('GREETING', locale), examples: EXAMPLES[locale] };
  }
}
