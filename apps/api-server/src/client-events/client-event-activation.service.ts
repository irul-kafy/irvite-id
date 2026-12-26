import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import type { Prisma } from 'database';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { normalizeIndonesianPhone } from '../client-auth/client-auth.service';
import type { ClientSession } from '../client-auth/client-session.guard';
import { PrismaService } from '../database/prisma.service';
import { isDesignLive } from '../event-designs/own-design';
import { assertWritable, lockOwnedEvent } from '../events/owned-event';
import {
  buildOrderPricingSnapshot,
  loadMasterPricingConfigFromPrisma,
} from '../orders/packages';
import { whatActivationNeeds } from './activation-readiness';
import { recordClientActivity } from './client-activity';
import type { ActivateClientEventDto } from './dto/activate-client-event.dto';

const ACTIVATION_FIELDS = {
  referenceCode: true,
  packageCode: true,
  priceAmount: true,
  status: true,
} satisfies Prisma.OrderSelect;

type Activation = Prisma.OrderGetPayload<{ select: typeof ACTIVATION_FIELDS }>;

@Injectable()
export class ClientEventActivationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  /**
   * Asks for a package. An invitation has one order: asking again answers with the
   * order there is, unless it was cancelled or never had a package.
   */
  async activate(
    client: ClientSession,
    eventId: string,
    dto: ActivateClientEventDto,
  ): Promise<Activation> {
    const clientWhatsapp = normalizeIndonesianPhone(dto.clientWhatsapp);
    if (!/^\d{9,15}$/.test(clientWhatsapp)) {
      throw new BadRequestException('Nomor WhatsApp belum benar.');
    }
    const pricing = await this.priceOf(dto);

    const { order, isNew } = await this.prisma.$transaction(async (tx) => {
      const event = await lockOwnedEvent(tx, eventId, client.id);
      const existing = event.order;
      if (
        existing &&
        existing.status !== 'CANCELLED' &&
        existing.packageCode !== 'UNSELECTED'
      ) {
        const { referenceCode, packageCode, priceAmount, status } = existing;
        return {
          order: { referenceCode, packageCode, priceAmount, status },
          isNew: false,
        };
      }
      assertWritable(event);
      const need = whatActivationNeeds({
        designLive: await isDesignLive(tx, event),
        content: event.content,
        eventDate: event.eventDate,
      });
      if (need) {
        throw new ConflictException({
          statusCode: 409,
          code: 'NOT_READY',
          message: need.message,
        });
      }

      const data = {
        clientName: client.name,
        clientWhatsapp,
        packageCode: pricing.packageCode,
        priceAmount: pricing.priceAmount,
        pricingVersion: pricing.pricingVersion,
        options: pricing.options as unknown as Prisma.InputJsonValue,
        status: 'AWAITING_PAYMENT' as const,
      };
      if (!existing) {
        return {
          order: await tx.order.create({
            data: {
              ...data,
              eventId,
              clientAccountId: client.id,
              referenceCode: `IRV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            },
            select: ACTIVATION_FIELDS,
          }),
          isNew: true,
        };
      }
      // Paying sets the active period again, from the new package.
      if (event.status === 'DRAFT') {
        await tx.event.update({
          where: { id: eventId },
          data: { activeUntil: null },
        });
      }
      return {
        order: await tx.order.update({
          where: { id: existing.id },
          data: { ...data, paidAt: null, paymentProofMediaId: null },
          select: ACTIVATION_FIELDS,
        }),
        isNew: true,
      };
    });

    if (isNew) {
      await recordClientActivity(
        this.activityLogs,
        client,
        eventId,
        'CLIENT_EVENT_ACTIVATION',
        { referenceCode: order.referenceCode, packageCode: order.packageCode },
      );
    }
    return order;
  }

  private async priceOf(dto: ActivateClientEventDto) {
    let config: Awaited<ReturnType<typeof loadMasterPricingConfigFromPrisma>>;
    try {
      config = await loadMasterPricingConfigFromPrisma(this.prisma, {
        strict: true,
      });
    } catch {
      throw new ServiceUnavailableException(
        'Harga paket sedang tidak bisa dibaca. Coba lagi sebentar lagi.',
      );
    }
    try {
      return buildOrderPricingSnapshot(
        dto.packageCode,
        dto.options,
        null,
        config,
      );
    } catch {
      throw new BadRequestException(
        'Pilihan paket ini tidak bisa dipakai. Pilih lagi paketnya.',
      );
    }
  }
}
