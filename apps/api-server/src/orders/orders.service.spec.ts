/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OrderStatus, Role } from 'database';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { PrismaService } from '../database/prisma.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { resolveOrderMaxGuests } from './packages';
import { resetMasterPricingCacheForTests } from '../../test/test-utils';

describe('OrdersService', () => {
  let service: OrdersService;
  let prisma: {
    eventDesignVersion: { findFirst: jest.Mock };
    event: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    order: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      groupBy: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    masterPricingConfig: {
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    activityLog: {
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    guest: {
      count: jest.Mock;
    };
  };

  const mockEvent = {
    id: 'evt-123',
    title: 'Pernikahan Rian & Maya',
    slug: 'rian-maya',
    eventDate: new Date('2026-12-01T10:00:00.000Z'),
    activeUntil: null,
    status: 'DRAFT',
    order: null,
  };

  const mockOrder = {
    id: 'ord-123',
    eventId: 'evt-123',
    referenceCode: 'IRV-ABC123',
    clientName: 'Rian Pratama',
    clientWhatsapp: '081234567890',
    packageCode: 'GOLD',
    priceAmount: 199000,
    status: OrderStatus.DRAFT,
    paidAt: null,
    paymentProofMediaId: null,
    notes: 'Catatan pesanan',
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-01T00:00:00.000Z'),
    event: mockEvent,
  };

  beforeEach(async () => {
    resetMasterPricingCacheForTests();
    prisma = {
      eventDesignVersion: { findFirst: jest.fn().mockResolvedValue(null) },
      event: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      order: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      masterPricingConfig: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'mpc-1', version: 1 }),
      },
      activityLog: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
      },
      guest: {
        count: jest.fn().mockResolvedValue(0),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  describe('createOrder', () => {
    it('creates an order and sets activeUntil on event if missing', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        activeUntil: null,
      });
      prisma.event.update.mockResolvedValue({ ...mockEvent });
      prisma.order.create.mockResolvedValue({
        ...mockOrder,
        packageCode: 'GOLD',
        priceAmount: 199000,
      });

      const result = await service.createOrder({
        eventId: 'evt-123',
        clientName: 'Rian Pratama',
        clientWhatsapp: '081234567890',
        packageCode: 'GOLD',
      });

      expect(prisma.event.findUnique).toHaveBeenCalledWith({
        where: { id: 'evt-123' },
        include: { order: true },
      });
      expect(prisma.event.update).toHaveBeenCalled();
      expect(prisma.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventId: 'evt-123',
            clientName: 'Rian Pratama',
            packageCode: 'GOLD',
            priceAmount: 199000,
            status: OrderStatus.DRAFT,
          }),
        }),
      );
      expect(result.packageCode).toBe('GOLD');
    });

    it('throws NotFoundException if event does not exist', async () => {
      prisma.event.findUnique.mockResolvedValue(null);

      await expect(
        service.createOrder({
          eventId: 'non-existent',
          clientName: 'Test',
          clientWhatsapp: '08123',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException if event already has an order', async () => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        order: { id: 'ord-existing', referenceCode: 'IRV-EXIST' },
      });

      await expect(
        service.createOrder({
          eventId: 'evt-123',
          clientName: 'Test',
          clientWhatsapp: '08123',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('fails clearly with ServiceUnavailableException (503) when master pricing cannot be read', async () => {
      prisma.masterPricingConfig.findFirst.mockRejectedValue(
        new Error('Database cluster unavailable'),
      );
      prisma.activityLog.findFirst.mockRejectedValue(
        new Error('Database cluster unavailable'),
      );

      await expect(
        service.createOrder({
          eventId: 'evt-123',
          clientName: 'Test Client',
          clientWhatsapp: '081234567890',
          packageCode: 'GOLD',
        }),
      ).rejects.toThrow(ServiceUnavailableException);

      await expect(
        service.createOrder({
          eventId: 'evt-123',
          clientName: 'Test Client',
          clientWhatsapp: '081234567890',
          packageCode: 'GOLD',
        }),
      ).rejects.toThrow(
        /konfigurasi harga master tidak dapat dibaca \(Gagal membaca konfigurasi harga master dari database: Database cluster unavailable\)/,
      );

      expect(prisma.order.create).not.toHaveBeenCalled();
    });
  });

  describe('createOrder actor scoping (M2)', () => {
    const adminOwner = { id: 'admin-1', role: Role.ADMIN };
    const otherAdmin = { id: 'admin-2', role: Role.ADMIN };
    const superAdmin = { id: 'sa-1', role: Role.SUPER_ADMIN };
    const baseDto = {
      eventId: 'evt-123',
      clientName: 'Rian Pratama',
      clientWhatsapp: '081234567890',
    };

    beforeEach(() => {
      prisma.event.findUnique.mockResolvedValue({
        ...mockEvent,
        userId: 'admin-1',
      });
      prisma.event.update.mockResolvedValue({ ...mockEvent });
      prisma.order.create.mockResolvedValue({ ...mockOrder });
    });

    it('ADMIN cannot create an order on an event they do not own', async () => {
      await expect(
        service.createOrder(baseDto, otherAdmin),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.order.create).not.toHaveBeenCalled();
      expect(prisma.event.update).not.toHaveBeenCalled();
    });

    it('ADMIN cannot supply priceAmount', async () => {
      await expect(
        service.createOrder({ ...baseDto, priceAmount: 0 }, adminOwner),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.order.create).not.toHaveBeenCalled();
    });

    it('ADMIN cannot supply packageCode', async () => {
      await expect(
        service.createOrder({ ...baseDto, packageCode: 'GOLD' }, adminOwner),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.order.create).not.toHaveBeenCalled();
    });

    it('ADMIN on own event gets the catalog default package and price', async () => {
      await service.createOrder(baseDto, adminOwner);
      expect(prisma.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            packageCode: 'UNSELECTED',
            priceAmount: 0,
          }),
        }),
      );
    });

    it('SUPER_ADMIN can still create on any event with package and price', async () => {
      await service.createOrder(
        { ...baseDto, packageCode: 'GOLD', priceAmount: 150000 },
        superAdmin,
      );
      expect(prisma.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            packageCode: 'GOLD',
            priceAmount: 150000,
          }),
        }),
      );
    });

    it('controller passes the current user to the service', async () => {
      const ordersService = { createOrder: jest.fn().mockResolvedValue({}) };
      const controller = new OrdersController(
        ordersService as unknown as OrdersService,
      );
      const user = { id: 'admin-1', role: Role.ADMIN };
      await controller.createOrder(user as never, baseDto);
      expect(ordersService.createOrder).toHaveBeenCalledWith(baseDto, user);
    });
  });

  describe('getOrder', () => {
    it('returns an order by id or reference code', async () => {
      prisma.order.findFirst.mockResolvedValue(mockOrder);

      const res = await service.getOrder('ord-123');
      expect(res.id).toBe('ord-123');
      expect(prisma.order.findFirst).toHaveBeenCalledWith({
        where: {
          OR: [{ id: 'ord-123' }, { referenceCode: 'ord-123' }],
        },
        select: expect.objectContaining({
          event: {
            include: { template: true },
          },
        }),
      });
    });

    it('throws NotFoundException if order not found', async () => {
      prisma.order.findFirst.mockResolvedValue(null);

      await expect(service.getOrder('unknown')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('listOrders', () => {
    it('returns orders list, pagination metadata, and status counts', async () => {
      prisma.order.count.mockResolvedValue(1);
      prisma.order.findMany.mockResolvedValue([mockOrder]);
      prisma.order.groupBy.mockResolvedValue([
        { status: OrderStatus.DRAFT, _count: { _all: 1 } },
      ]);

      const result = await service.listOrders({ page: 1, limit: 10 });
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
      expect(result.counts.DRAFT).toBe(1);
      expect(result.counts.TOTAL).toBe(1);
    });

    it('propagates error without swallowing when order query fails', async () => {
      prisma.order.count.mockRejectedValue(
        new Error('Database query connection timeout'),
      );

      await expect(service.listOrders({})).rejects.toThrow(
        'Database query connection timeout',
      );
    });

    it('scopes orders to tenant events for ADMIN role', async () => {
      prisma.order.count.mockResolvedValue(1);
      prisma.order.findMany.mockResolvedValue([mockOrder]);
      prisma.order.groupBy.mockResolvedValue([]);

      await service.listOrders({}, { id: 'adm-tenant-1', role: Role.ADMIN });

      expect(prisma.order.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          event: { userId: 'adm-tenant-1' },
        }),
      });
      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            event: { userId: 'adm-tenant-1' },
          }),
        }),
      );
    });

    it('does not scope orders for SUPER_ADMIN role (sees all tenants)', async () => {
      prisma.order.count.mockResolvedValue(1);
      prisma.order.findMany.mockResolvedValue([mockOrder]);
      prisma.order.groupBy.mockResolvedValue([]);

      await service.listOrders({}, { id: 'super-1', role: Role.SUPER_ADMIN });

      expect(prisma.order.count).toHaveBeenCalledWith({
        where: expect.not.objectContaining({
          event: expect.anything(),
        }),
      });
    });
  });

  describe('updateOrder', () => {
    it('allows valid status transition and sets paidAt on payment', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.AWAITING_PAYMENT,
      });
      prisma.event.update.mockResolvedValue({ ...mockEvent });
      prisma.order.update.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.PAID,
        paidAt: new Date(),
      });

      const updated = await service.updateOrder('ord-123', {
        status: OrderStatus.PAID,
      });

      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: OrderStatus.PAID,
            paidAt: expect.any(Date),
          }),
        }),
      );
      expect(updated.status).toBe(OrderStatus.PAID);
    });

    it('rejects ADMIN updating an order belonging to another tenant', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        event: {
          ...mockEvent,
          userId: 'other-user-999',
        },
      });

      await expect(
        service.updateOrder(
          'ord-123',
          { status: OrderStatus.AWAITING_PAYMENT },
          { id: 'adm-user-1', role: Role.ADMIN },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('publishes event when order becomes LIVE', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.PAID,
        event: { ...mockEvent, status: 'DRAFT' },
      });
      prisma.event.update.mockResolvedValue({
        ...mockEvent,
        status: 'PUBLISHED',
      });
      prisma.order.update.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.LIVE,
      });

      await service.updateOrder('ord-123', {
        status: OrderStatus.LIVE,
      });

      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: mockOrder.eventId },
        data: { status: 'PUBLISHED' },
      });
    });

    it('does not go LIVE while the design of the event is still a draft', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.PAID,
        event: { ...mockEvent, status: 'DRAFT', templateId: null },
      });
      prisma.eventDesignVersion.findFirst.mockImplementation(
        ({ where }: { where: { status: string } }) =>
          Promise.resolve(where.status === 'DRAFT' ? { id: 'v1' } : null),
      );

      await expect(
        service.updateOrder('ord-123', { status: OrderStatus.LIVE }),
      ).rejects.toThrow('Tayangkan desain undangan dulu.');
      expect(prisma.event.update).not.toHaveBeenCalled();
      expect(prisma.order.update).not.toHaveBeenCalled();
    });

    it('rejects invalid status transition with BadRequestException', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.DRAFT,
      });

      // DRAFT cannot directly jump to LIVE
      await expect(
        service.updateOrder('ord-123', {
          status: OrderStatus.LIVE,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows admin to update final priceAmount (discount) while preserving options.computedTotal', async () => {
      const existingOptions = {
        computedTotal: 499_000,
        lineItems: [
          {
            code: 'PACKAGE_SIGNATURE',
            label: 'Paket Signature (300 tamu)',
            quantity: 1,
            unitPrice: 499_000,
            amount: 499_000,
          },
        ],
        entitlements: { maxGuests: 300 },
      };
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'SIGNATURE',
        priceAmount: 499_000,
        options: existingOptions,
      });
      prisma.order.update.mockResolvedValue({
        ...mockOrder,
        packageCode: 'SIGNATURE',
        priceAmount: 450_000,
        options: existingOptions,
      });

      const updated = await service.updateOrder('ord-123', {
        priceAmount: 450_000,
      });

      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            priceAmount: 450_000,
          }),
        }),
      );
      const updateCallData = (
        prisma.order.update.mock.calls[0] as [{ data: Record<string, unknown> }]
      )[0].data;
      expect(updateCallData.options).toBeUndefined();
      expect(updated.priceAmount).toBe(450_000);
    });

    it('changes package and options to raise or lower maxGuests while preserving admin discounted priceAmount', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'INTIMATE',
        priceAmount: 250_000, // Admin had given a discount from 299_000
        options: {
          computedTotal: 299_000,
          entitlements: { maxGuests: 150 },
        },
      });
      prisma.guest.count.mockResolvedValue(40);
      prisma.order.update.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          ...mockOrder,
          ...data,
        }),
      );

      // 1) Upgrade to SIGNATURE with capacityTier 600 and 1 extra petugas
      const upgraded = await service.updateOrder('ord-123', {
        packageCode: 'SIGNATURE',
        options: {
          capacityTier: 600,
          extraPetugas: 1,
        },
      });

      expect(upgraded.packageCode).toBe('SIGNATURE');
      // Discounted final price (250_000) is preserved when priceAmount is not overridden
      expect(upgraded.priceAmount).toBe(250_000);
      const upgradedOptions = upgraded.options as {
        computedTotal: number;
        entitlements: { maxGuests: number; petugasCount: number };
      };
      // SIGNATURE (499_000) + upgrade 300->600 (150_000) + 1 petugas (80_000) = 729_000
      expect(upgradedOptions.computedTotal).toBe(729_000);
      expect(upgradedOptions.entitlements.maxGuests).toBe(600);
      expect(upgradedOptions.entitlements.petugasCount).toBe(3);

      // 2) Lower package to SACRED (maxGuests 50) when event has 40 guests -> allowed
      const lowered = await service.updateOrder('ord-123', {
        packageCode: 'SACRED',
      });
      const loweredOptions = lowered.options as {
        computedTotal: number;
        entitlements: { maxGuests: number };
      };
      expect(lowered.packageCode).toBe('SACRED');
      expect(loweredOptions.entitlements.maxGuests).toBe(50);
      expect(loweredOptions.computedTotal).toBe(149_000);
      expect(lowered.priceAmount).toBe(250_000);
    });

    it('upgrades UNSELECTED order to SIGNATURE and updates event maxGuests from 50 to 300', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'UNSELECTED',
        priceAmount: 0,
        options: {
          computedTotal: 0,
          entitlements: { maxGuests: 50 },
        },
      });
      prisma.guest.count.mockResolvedValue(50);
      prisma.order.update.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          ...mockOrder,
          ...data,
        }),
      );

      const updated = await service.updateOrder('ord-123', {
        packageCode: 'SIGNATURE',
      });

      expect(updated.packageCode).toBe('SIGNATURE');
      expect(updated.priceAmount).toBe(499_000);
      expect(
        resolveOrderMaxGuests({
          packageCode: updated.packageCode,
          options: updated.options,
        }),
      ).toBe(300);
    });

    it('rejects lowering package/capacity below existing guest count with a clear error message', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'SIGNATURE',
        priceAmount: 499_000,
        options: {
          computedTotal: 499_000,
          entitlements: { maxGuests: 300 },
        },
      });
      prisma.guest.count.mockResolvedValue(120);

      await expect(
        service.updateOrder('ord-123', {
          packageCode: 'SACRED',
        }),
      ).rejects.toThrow(/sudah memiliki 120 tamu terdaftar/);
      expect(prisma.order.update).not.toHaveBeenCalled();
    });

    it('does not count crew guests when lowering the package capacity', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'SIGNATURE',
        priceAmount: 499_000,
        options: {
          computedTotal: 499_000,
          entitlements: { maxGuests: 300 },
        },
      });
      // 50 regular guests plus 5 crew; SACRED allows 50.
      prisma.guest.count.mockImplementation(
        ({ where }: { where: { category?: { not?: string } } }) =>
          Promise.resolve(where.category?.not === 'CREW_VENDOR' ? 50 : 55),
      );
      prisma.order.update.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          ...mockOrder,
          ...data,
        }),
      );

      await service.updateOrder('ord-123', { packageCode: 'SACRED' });

      expect(prisma.order.update).toHaveBeenCalledTimes(1);
    });

    it('enforces role access: rejects STAFF in updateOrder and restricts OrdersController endpoints to SUPER_ADMIN and ADMIN', async () => {
      await expect(
        service.updateOrder(
          'ord-123',
          { packageCode: 'INTIMATE' },
          { id: 'staff-1', role: Role.STAFF },
        ),
      ).rejects.toThrow(ForbiddenException);

      const patchRoles = Reflect.getMetadata(
        ROLES_KEY,
        OrdersController.prototype.updateOrder,
      );
      expect(patchRoles).toEqual([Role.SUPER_ADMIN, Role.ADMIN]);
    });

    it('resolveOrderMaxGuests returns null for legacy SILVER/GOLD/PLATINUM orders and orders without options', () => {
      expect(
        resolveOrderMaxGuests({ packageCode: 'GOLD', options: null }),
      ).toBeNull();
      expect(
        resolveOrderMaxGuests({
          packageCode: 'GOLD',
          options: { entitlements: { maxGuests: 300 } },
        }),
      ).toBeNull();
      expect(
        resolveOrderMaxGuests({ packageCode: 'SILVER', options: null }),
      ).toBeNull();
      expect(
        resolveOrderMaxGuests({ packageCode: 'PLATINUM', options: null }),
      ).toBeNull();
      expect(
        resolveOrderMaxGuests({ packageCode: 'SIGNATURE', options: null }),
      ).toBeNull();
    });

    it('allows SUPER_ADMIN to build a custom package with arbitrary guests, custom per-service prices, and strikethrough originalPriceAmount', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'CUSTOM',
        priceAmount: 149_000,
        options: {
          computedTotal: 149_000,
          entitlements: { maxGuests: 50 },
        },
      });
      prisma.guest.count.mockResolvedValue(200);
      prisma.order.update.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          ...mockOrder,
          ...data,
        }),
      );

      const updated = await service.updateOrder(
        'ord-123',
        {
          packageCode: 'CUSTOM',
          options: {
            akrilik: true,
            gladi: true,
            supervisor: 1,
          },
          superAdminCustom: {
            customPackageName: 'Paket VVIP Ballroom 1500 Tamu',
            customMaxGuests: 1500,
            extraPetugas: 6,
            extraHoursPerPetugas: 2,
            unitPrices: {
              basePrice: 1_000_000,
              petugasUnit: 100_000,
              petugasExtraHour: 20_000,
              supervisor: 150_000,
              akrilik: 0,
              gladi: 100_000,
            },
            customLineItems: [
              { label: 'Layar Sapa LED', quantity: 1, unitPrice: 300_000 },
            ],
            entitlements: {
              googleSheetLive: true,
              postEventReport: true,
            },
          },
          originalPriceAmount: 2_390_000,
          priceAmount: 2_100_000,
        },
        { id: 'super-1', role: Role.SUPER_ADMIN },
      );

      expect(updated.priceAmount).toBe(2_100_000);
      const savedOpts = updated.options as {
        computedTotal: number;
        originalPriceAmount: number;
        customPackageName: string;
        entitlements: {
          maxGuests: number;
          petugasCount: number;
          googleSheetLive: boolean;
          postEventReport: boolean;
        };
      };
      // 1,000k + (6*100k=600k) + (6*2*20k=240k) + 150k + 0 + 100k + 300k = 2,390,000
      expect(savedOpts.computedTotal).toBe(2_390_000);
      expect(savedOpts.originalPriceAmount).toBe(2_390_000);
      expect(savedOpts.customPackageName).toBe('Paket VVIP Ballroom 1500 Tamu');
      expect(savedOpts.entitlements.maxGuests).toBe(1500);
      expect(savedOpts.entitlements.petugasCount).toBe(6);
      expect(savedOpts.entitlements.googleSheetLive).toBe(true);
      expect(savedOpts.entitlements.postEventReport).toBe(true);
      expect(
        resolveOrderMaxGuests({
          packageCode: updated.packageCode,
          options: updated.options,
        }),
      ).toBe(1500);
    });

    it('forbids regular ADMIN from using superAdminCustom, originalPriceAmount, or overriding priceAmount', async () => {
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'SIGNATURE',
        priceAmount: 499_000,
      });

      await expect(
        service.updateOrder(
          'ord-123',
          {
            superAdminCustom: {
              customMaxGuests: 2000,
              unitPrices: { petugasUnit: 50_000 },
            },
          },
          { id: 'adm-1', role: Role.ADMIN },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateOrder(
          'ord-123',
          {
            originalPriceAmount: 649_000,
          },
          { id: 'adm-1', role: Role.ADMIN },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateOrder(
          'ord-123',
          {
            priceAmount: 350_000,
          },
          { id: 'adm-1', role: Role.ADMIN },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateOrder(
          'ord-123',
          {
            packageCode: 'INTIMATE',
          },
          { id: 'adm-1', role: Role.ADMIN },
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.order.update).not.toHaveBeenCalled();
    });
  });

  describe('Master Pricing Config (SUPER_ADMIN only)', () => {
    it('allows SUPER_ADMIN to save master pricing config and applies updated rates to subsequent order calculations', async () => {
      const saved = await service.saveMasterPricingConfig(
        {
          serviceRates: {
            petugasUnit: 95_000,
          },
          presetPackages: {
            SIGNATURE: {
              name: 'Signature Spesial',
              price: 2_100_000,
              originalPrice: 2_390_000,
            },
          },
        },
        { id: 'super-1', role: Role.SUPER_ADMIN },
      );

      expect(saved.serviceRates.petugasUnit).toBe(95_000);
      expect(saved.presetPackages.SIGNATURE.price).toBe(2_100_000);
      expect(saved.presetPackages.SIGNATURE.originalPrice).toBe(2_390_000);
      expect(prisma.masterPricingConfig.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            version: 1,
            createdBy: 'super-1',
          }),
        }),
      );
      expect(prisma.activityLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'PRICING_MASTER_CONFIG',
            metadata: expect.objectContaining({
              version: 1,
              action: 'UPDATE_MASTER_PRICING',
            }),
          }),
        }),
      );

      const loaded = await service.getMasterPricingConfig();
      expect(loaded.presetPackages.SIGNATURE.price).toBe(2_100_000);

      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        packageCode: 'UNSELECTED',
        priceAmount: 0,
      });
      prisma.order.update.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          ...mockOrder,
          ...data,
        }),
      );

      const updatedOrder = await service.updateOrder(
        'ord-123',
        {
          packageCode: 'SIGNATURE',
          options: { extraPetugas: 1 },
        },
        { id: 'super-1', role: Role.SUPER_ADMIN },
      );

      expect(updatedOrder.priceAmount).toBe(2_100_000 + 95_000);
    });

    it('forbids regular ADMIN or STAFF from updating master pricing config', async () => {
      await expect(
        service.saveMasterPricingConfig(
          { serviceRates: { petugasUnit: 50_000 } },
          { id: 'adm-1', role: Role.ADMIN },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.saveMasterPricingConfig(
          { serviceRates: { petugasUnit: 50_000 } },
          { id: 'staff-1', role: Role.STAFF },
        ),
      ).rejects.toThrow(ForbiddenException);

      const putRoles = Reflect.getMetadata(
        ROLES_KEY,
        OrdersController.prototype.updatePricingConfig,
      );
      expect(putRoles).toEqual([Role.SUPER_ADMIN]);
    });

    it('throws error directly when masterPricingConfig.create fails to persist (does not swallow)', async () => {
      prisma.masterPricingConfig.create.mockRejectedValue(
        new Error('Database disk full or write failed'),
      );

      await expect(
        service.saveMasterPricingConfig(
          { serviceRates: { petugasUnit: 50_000 } },
          { id: 'super-1', role: Role.SUPER_ADMIN },
        ),
      ).rejects.toThrow('Database disk full or write failed');
    });

    it('getPublicPricingConfig sets X-Pricing-Source: default when falling back to default', async () => {
      prisma.masterPricingConfig.findFirst.mockResolvedValue(null);
      prisma.activityLog.findFirst.mockResolvedValue(null);

      const controller = new OrdersController(service);
      const headers: Record<string, string> = {};
      const mockRes = {
        setHeader: (name: string, val: string) => {
          headers[name] = val;
        },
      } as any;

      const result = await controller.getPublicPricingConfig(mockRes);
      expect(result).toBeDefined();
      expect(headers['X-Pricing-Source']).toBe('default');
    });

    it('getPublicPricingConfig sets X-Pricing-Source: database when config loaded from database', async () => {
      prisma.masterPricingConfig.findFirst.mockResolvedValue({
        id: 'mpc-1',
        version: 1,
        config: { rates: { petugasUnit: 70_000 } },
        createdAt: new Date(),
      });

      const controller = new OrdersController(service);
      const headers: Record<string, string> = {};
      const mockRes = {
        setHeader: (name: string, val: string) => {
          headers[name] = val;
        },
      } as any;

      const result = await controller.getPublicPricingConfig(mockRes);
      expect(result).toBeDefined();
      expect(headers['X-Pricing-Source']).toBe('database');
    });
  });

  describe('expireEventsCron', () => {
    it('archives published events that have passed their activeUntil date', async () => {
      const expiredEvent = {
        id: 'evt-expired-1',
        title: 'Acara Lampau',
        slug: 'acara-lampau',
        activeUntil: new Date('2026-01-01T00:00:00.000Z'),
        eventDate: new Date('2025-07-01T00:00:00.000Z'),
      };

      prisma.event.findMany.mockResolvedValue([expiredEvent]);
      prisma.event.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.expireEventsCron();
      const [[query]] = prisma.event.findMany.mock.calls as [
        [{ where: { status: string } }],
      ];
      const expiredWhere = query.where;

      expect(result.archivedCount).toBe(1);
      expect(result.eventIds).toContain('evt-expired-1');
      expect(prisma.event.updateMany).toHaveBeenCalledWith({
        where: { ...expiredWhere, id: { in: ['evt-expired-1'] } },
        data: { status: 'ARCHIVED' },
      });
      expect(expiredWhere.status).toBe('PUBLISHED');
    });

    it('works through more than one batch', async () => {
      const page = (from: number, size: number) =>
        Array.from({ length: size }, (_, i) => ({ id: `e${from + i}` }));
      prisma.event.findMany
        .mockResolvedValueOnce(page(0, 200))
        .mockResolvedValueOnce(page(200, 5));
      prisma.event.updateMany
        .mockResolvedValueOnce({ count: 200 })
        .mockResolvedValueOnce({ count: 5 });

      const result = await service.expireEventsCron();

      expect(result.archivedCount).toBe(205);
      expect(result.eventIds).toHaveLength(100);
      expect(prisma.event.updateMany).toHaveBeenCalledTimes(2);
    });

    it('reports nothing archived when the event was extended in between, and stops', async () => {
      prisma.event.findMany.mockResolvedValue(
        Array.from({ length: 200 }, (_, i) => ({ id: `e${i}` })),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 0 });

      const result = await service.expireEventsCron();

      expect(result.archivedCount).toBe(0);
      expect(prisma.event.findMany).toHaveBeenCalledTimes(20);
    });

    it('returns archivedCount 0 when no events are expired (idempotent)', async () => {
      prisma.event.findMany.mockResolvedValue([]);

      const result = await service.expireEventsCron();

      expect(result.archivedCount).toBe(0);
      expect(result.eventIds).toEqual([]);
      expect(prisma.event.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('activity log is awaited and never breaks the request (P6)', () => {
    async function buildWithRecord(record: jest.Mock) {
      const moduleRef: TestingModule = await Test.createTestingModule({
        providers: [
          OrdersService,
          { provide: PrismaService, useValue: prisma },
          { provide: ActivityLogsService, useValue: { record } },
        ],
      }).compile();
      return moduleRef.get<OrdersService>(OrdersService);
    }

    it('createOrder waits for the audit write before returning', async () => {
      let written = false;
      const record = jest.fn().mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        written = true;
      });
      const svc = await buildWithRecord(record);
      prisma.event.findUnique.mockResolvedValue({ ...mockEvent });
      prisma.event.update.mockResolvedValue({ ...mockEvent });
      prisma.order.create.mockResolvedValue({ ...mockOrder });

      await svc.createOrder({
        eventId: 'evt-123',
        clientName: 'Rian Pratama',
        clientWhatsapp: '081234567890',
        packageCode: 'GOLD',
      });

      expect(written).toBe(true);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ORDER_CREATE' }),
      );
    });

    it('says which admin changed an order', async () => {
      const record = jest.fn().mockResolvedValue(undefined);
      const svc = await buildWithRecord(record);
      prisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.AWAITING_PAYMENT,
      });
      prisma.event.update.mockResolvedValue({ ...mockEvent });
      prisma.order.update.mockResolvedValue({ ...mockOrder });

      await svc.updateOrder(
        'ord-123',
        { status: OrderStatus.PAID },
        { id: 'admin-1', role: Role.SUPER_ADMIN },
      );

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ORDER_UPDATE',
          actorUserId: 'admin-1',
          actorRole: Role.SUPER_ADMIN,
        }),
      );
    });

    it('expireEventsCron waits for the audit write and survives a failing logger', async () => {
      const record = jest.fn().mockRejectedValue(new Error('db down'));
      const svc = await buildWithRecord(record);
      prisma.event.findMany.mockResolvedValue([
        { id: 'evt-x', title: 't', slug: 's', activeUntil: new Date(0) },
      ]);
      prisma.event.updateMany.mockResolvedValue({ count: 1 });

      const result = await svc.expireEventsCron();

      expect(result.archivedCount).toBe(1);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'CRON_EXPIRE_EVENTS' }),
      );
    });
  });
});
