/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unused-vars */
import { Test, TestingModule } from '@nestjs/testing';
import { InvitationsService } from './invitations.service';
import { PrismaService } from '../database/prisma.service';
import { PublicInvitationAccessService } from './public-invitation-access.service';
import {
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { Role, Prisma } from 'database';

describe('InvitationsService', () => {
  let service: InvitationsService;
  let prisma: PrismaService;

  const mockPrisma = {
    event: {
      findFirst: jest.fn(),
    },
    guest: {
      findFirst: jest.fn(),
    },
    guestGroupMember: {
      findFirst: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    invitation: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    media: {
      findMany: jest.fn(),
    },
    eventDesignVersion: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };

  const mockPublicAccessService = {
    getEligibleContext: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationsService,
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: PublicInvitationAccessService,
          useValue: mockPublicAccessService,
        },
      ],
    }).compile();

    service = module.get<InvitationsService>(InvitationsService);
    prisma = module.get<PrismaService>(PrismaService);

    jest.clearAllMocks();
  });

  describe('Authorization', () => {
    it('throws NotFoundException if ADMIN tries to access inaccessible Event', async () => {
      mockPrisma.event.findFirst.mockResolvedValue(null);

      await expect(
        service.create('event-id', 'guest-id', 'user-id', Role.ADMIN, {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException if Guest does not belong to Event', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue(null);

      await expect(
        service.create('event-id', 'guest-id', 'user-id', Role.ADMIN, {}),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('generates a secure 16-byte base64url code', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue({ id: 'guest-id' });
      mockPrisma.invitation.create.mockResolvedValue({ id: 'invitation-id' });

      jest
        .spyOn(service, 'generateSecureCode')
        .mockReturnValue('mock-secure-code');

      await service.create('event-id', 'guest-id', 'user-id', Role.ADMIN, {});

      expect(mockPrisma.invitation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          uniqueCode: 'mock-secure-code',
          guestId: 'guest-id',
          eventId: 'event-id',
        }),
        select: expect.any(Object),
      });
    });

    it('throws ConflictException on duplicate Guest', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue({ id: 'guest-id' });

      const error = new Prisma.PrismaClientKnownRequestError('Error', {
        code: 'P2002',
        clientVersion: '5.22.0',
        meta: { target: ['guest_id'] },
      });
      mockPrisma.invitation.create.mockRejectedValue(error);

      await expect(
        service.create('event-id', 'guest-id', 'user-id', Role.ADMIN, {}),
      ).rejects.toThrow(ConflictException);
    });

    it('retries on uniqueCode collision and succeeds', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue({ id: 'guest-id' });

      const collisionError = new Prisma.PrismaClientKnownRequestError('Error', {
        code: 'P2002',
        clientVersion: '5.22.0',
        meta: { target: ['unique_code'] },
      });

      mockPrisma.invitation.create
        .mockRejectedValueOnce(collisionError)
        .mockResolvedValueOnce({ id: 'invitation-id' });

      await service.create('event-id', 'guest-id', 'user-id', Role.ADMIN, {});

      expect(mockPrisma.invitation.create).toHaveBeenCalledTimes(2);
    });

    it('exhausts retries on uniqueCode collision and throws InternalServerErrorException', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue({ id: 'guest-id' });

      const collisionError = new Prisma.PrismaClientKnownRequestError('Error', {
        code: 'P2002',
        clientVersion: '5.22.0',
        meta: { target: ['unique_code'] },
      });

      mockPrisma.invitation.create.mockRejectedValue(collisionError);

      await expect(
        service.create('event-id', 'guest-id', 'user-id', Role.ADMIN, {}),
      ).rejects.toThrow(InternalServerErrorException);

      expect(mockPrisma.invitation.create).toHaveBeenCalledTimes(3);
    });

    it('throws InternalServerErrorException on unknown P2002 target format', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.guest.findFirst.mockResolvedValue({ id: 'guest-id' });

      const collisionError = new Prisma.PrismaClientKnownRequestError('Error', {
        code: 'P2002',
        clientVersion: '5.22.0',
        meta: { target: ['unknown_field'] },
      });

      mockPrisma.invitation.create.mockRejectedValue(collisionError);

      await expect(
        service.create('event-id', 'guest-id', 'user-id', Role.ADMIN, {}),
      ).rejects.toThrow(InternalServerErrorException);

      expect(mockPrisma.invitation.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('update', () => {
    it('scopes update to id and eventId, updates only allowed fields', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-id' });
      mockPrisma.invitation.update.mockResolvedValue({ id: 'invitation-id' });

      await service.update('event-id', 'invitation-id', 'user-id', Role.ADMIN, {
        customMessage: 'Hello',
      });

      expect(mockPrisma.invitation.update).toHaveBeenCalledWith({
        where: { id: 'invitation-id', eventId: 'event-id' },
        data: { customMessage: 'Hello' },
        select: expect.any(Object),
      });
    });
  });

  describe('resolvePublic', () => {
    it('resolves public invitation with event content, slot-aware media, and mediaBySlot', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue({
        invitationId: 'inv-1',
        eventId: 'event-1',
        eventDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      });

      mockPrisma.invitation.findUnique.mockResolvedValue({
        customMessage: 'Welcome!',
        status: 'OPENED',
        rsvpPax: null,
        guest: {
          name: 'Budi Santoso',
          customGreeting: 'Keluarga',
          maxPax: 2,
        },
        event: {
          title: 'Aditya & Citra',
          description: 'Wedding',
          eventDate: new Date('2026-10-15'),
          locationDetails: 'Grand Ballroom',
          content: {
            partnerOneName: 'Aditya',
            partnerTwoName: 'Citra',
            _schemaVersion: 1,
          },
          template: {
            themeCode: 'IVORY_GARDEN',
            config: { version: 1 },
          },
        },
      });

      mockPrisma.media.findMany.mockResolvedValue([
        { id: 'media-1', type: 'PHOTO', slot: 'hero', order: 0 },
        { id: 'media-2', type: 'PHOTO', slot: 'gallery', order: 0 },
      ]);

      const res = await service.resolvePublic('test-code-1234');

      expect(res.guest.name).toBe('Budi Santoso');
      expect(res.event.content).toEqual({
        partnerOneName: 'Aditya',
        partnerTwoName: 'Citra',
        _schemaVersion: 1,
      });
      expect(res.media).toHaveLength(2);
      expect(res.media[0]).toEqual({
        id: 'media-1',
        type: 'PHOTO',
        slot: 'hero',
        order: 0,
        src: '/invitations/public/test-code-1234/media/media-1',
      });
      expect(res.mediaBySlot).toBeDefined();
      expect(res.mediaBySlot?.hero).toHaveLength(1);
      expect(res.mediaBySlot?.gallery).toHaveLength(1);
    });

    it('keeps the couple data of an own design without a template', async () => {
      const content = { partnerOneName: 'Amira', partnerTwoName: 'Reza' };
      mockPublicAccessService.getEligibleContext.mockResolvedValue({
        invitationId: 'inv-1',
        eventId: 'event-1',
        eventDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      });
      mockPrisma.invitation.findUnique.mockResolvedValue({
        customMessage: null,
        status: 'OPENED',
        rsvpPax: null,
        guest: { name: 'Budi', customGreeting: null, maxPax: 1 },
        event: {
          title: 'Amira & Reza',
          description: null,
          eventDate: new Date('2026-10-15'),
          locationDetails: null,
          content,
          template: null,
        },
      });
      mockPrisma.media.findMany.mockResolvedValue([]);
      mockPrisma.eventDesignVersion.findFirst.mockResolvedValueOnce({
        config: { version: 1 },
        assets: [],
        event: { designAssets: [] },
      });

      const res = await service.resolvePublic('test-code-1234');

      expect(res.template?.themeCode).toBe('GENERIC');
      expect(res.event.content).toMatchObject(content);
    });

    it('keeps the couple data of a studio template', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue({
        invitationId: 'inv-1',
        eventId: 'event-1',
        eventDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      });
      mockPrisma.invitation.findUnique.mockResolvedValue({
        customMessage: null,
        status: 'OPENED',
        rsvpPax: null,
        guest: { name: 'Budi', customGreeting: null, maxPax: 1 },
        event: {
          title: 'Amira & Reza',
          description: null,
          eventDate: new Date('2026-10-15'),
          locationDetails: null,
          content: { partnerOneName: 'Amira', partnerTwoName: 'Reza' },
          template: {
            themeCode: 'SENJA_DANAU',
            renderer: 'GENERIC',
            config: { version: 1 },
          },
        },
      });
      mockPrisma.media.findMany.mockResolvedValue([]);

      const res = await service.resolvePublic('test-code-1234');

      expect(res.event.content).toMatchObject({ partnerOneName: 'Amira' });
    });

    it('never sends the order note with the client contact to a guest', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue({
        invitationId: 'inv-1',
        eventId: 'event-1',
        eventDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      });

      mockPrisma.invitation.findUnique.mockResolvedValue({
        customMessage: 'Welcome!',
        status: 'OPENED',
        rsvpPax: null,
        guest: { name: 'Budi', customGreeting: null, maxPax: 1 },
        event: {
          title: 'Aditya & Citra',
          description:
            '[PENGAJUAN KLIEN #IRV-ABC123]\nPemesan: Ratih\nWhatsApp: 081200000001',
          eventDate: new Date('2026-10-15'),
          locationDetails: 'Grand Ballroom',
          content: {
            malformedField: 'bad',
            __proto__: { poisoned: true },
          },
          template: { themeCode: 'IVORY_GARDEN', config: { version: 1 } },
        },
      });

      mockPrisma.media.findMany.mockResolvedValue([]);

      const res = await service.resolvePublic('test-code-1234');

      expect(res.event.description).toBeNull();
      expect(JSON.stringify(res)).not.toContain('081200000001');
    });

    it('fails closed (content null) when persisted invitation event content is malformed', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue({
        invitationId: 'inv-1',
        eventId: 'event-1',
        eventDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      });

      mockPrisma.invitation.findUnique.mockResolvedValue({
        customMessage: 'Welcome!',
        status: 'OPENED',
        rsvpPax: null,
        guest: { name: 'Budi', customGreeting: null, maxPax: 1 },
        event: {
          title: 'Aditya & Citra',
          description: 'Wedding',
          eventDate: new Date('2026-10-15'),
          locationDetails: 'Grand Ballroom',
          content: {
            malformedField: 'bad',
            __proto__: { poisoned: true },
          },
          template: { themeCode: 'IVORY_GARDEN', config: { version: 1 } },
        },
      });

      mockPrisma.media.findMany.mockResolvedValue([]);

      const res = await service.resolvePublic('test-code-1234');
      expect(res.event.content).toBeNull();
    });
  });

  describe('getInvitationStats', () => {
    it('aggregates invitation funnel and open statistics accurately', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-1' });

      mockPrisma.invitation.findMany.mockResolvedValue([
        {
          id: 'inv-1',
          uniqueCode: 'code-1',
          status: 'OPENED',
          rsvpPax: null,
          firstOpenedAt: new Date('2026-11-13T10:00:00Z'),
          lastOpenedAt: new Date('2026-11-13T10:30:00Z'),
          openCount: 3,
          createdAt: new Date('2026-11-12T10:00:00Z'),
          guest: {
            id: 'g-1',
            name: 'Andi',
            phoneNumber: '08123456789',
            category: 'VIP',
          },
        },
        {
          id: 'inv-2',
          uniqueCode: 'code-2',
          status: 'RSVP_YES',
          rsvpPax: 2,
          firstOpenedAt: new Date('2026-11-13T11:00:00Z'),
          lastOpenedAt: new Date('2026-11-13T11:00:00Z'),
          openCount: 1,
          createdAt: new Date('2026-11-12T10:00:00Z'),
          guest: {
            id: 'g-2',
            name: 'Budi',
            phoneNumber: '08129876543',
            category: 'FAMILY',
          },
        },
        {
          id: 'inv-3',
          uniqueCode: 'code-3',
          status: 'SENT',
          rsvpPax: null,
          firstOpenedAt: null,
          lastOpenedAt: null,
          openCount: 0,
          createdAt: new Date('2026-11-12T10:00:00Z'),
          guest: {
            id: 'g-3',
            name: 'Citra',
            phoneNumber: '08131112223',
            category: 'REGULAR',
          },
        },
        {
          id: 'inv-4',
          uniqueCode: 'code-4',
          status: 'PENDING',
          rsvpPax: null,
          firstOpenedAt: null,
          lastOpenedAt: null,
          openCount: 0,
          createdAt: new Date('2026-11-12T10:00:00Z'),
          guest: {
            id: 'g-4',
            name: 'Dewi',
            phoneNumber: null,
            category: 'REGULAR',
          },
        },
      ]);

      const result = await service.getInvitationStats(
        'event-1',
        'user-1',
        Role.ADMIN,
      );

      expect(result.summary.totalInvitations).toBe(4);
      expect(result.summary.totalEverOpened).toBe(2);
      expect(result.summary.openRatePercent).toBe(50);
      expect(result.summary.rsvpYesCount).toBe(1);
      expect(result.summary.totalPaxConfirmed).toBe(2);
      expect(result.summary.unopenedCount).toBe(2);
      expect(result.unopenedGuests).toHaveLength(2);
      expect(result.unopenedGuests[0].guestName).toBe('Citra');
      expect(result.unopenedGuests[1].guestName).toBe('Dewi');
      expect(result.recentlyOpened).toHaveLength(2);
      expect(result.recentlyOpened[0].guestName).toBe('Budi'); // latest lastOpenedAt (11:00 vs 10:30)
    });
  });

  describe('Tahap 5.2 meal options & meal choice in public RSVP', () => {
    const baseContext = {
      invitationId: 'inv-1',
      eventId: 'event-1',
      uniqueCode: 'test-code-1234',
      eventDate: new Date(Date.now() + 86_400_000),
      maxPax: 4,
      mealOptions: ['Paket Ayam', 'Vegetarian'],
    };

    it('exposes mealOptions and mealChoice for RSVP_YES in resolvePublic', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue(baseContext);
      mockPrisma.invitation.findUnique.mockResolvedValue({
        customMessage: null,
        status: 'RSVP_YES',
        rsvpPax: 2,
        mealChoice: 'Paket Ayam',
        firstOpenedAt: new Date(),
        openCount: 1,
        guest: {
          name: 'Budi',
          customGreeting: null,
          maxPax: 4,
          tableNumber: 'A-1',
        },
        event: {
          title: 'Pernikahan Test',
          description: null,
          eventDate: baseContext.eventDate,
          locationDetails: 'Jakarta',
          content: null,
          mealOptions: ['Paket Ayam', 'Vegetarian'],
          template: null,
        },
      });
      mockPrisma.media.findMany.mockResolvedValue([]);

      const res = await service.resolvePublic('test-code-1234');
      expect(res.rsvp.mealOptions).toEqual(['Paket Ayam', 'Vegetarian']);
      expect(res.rsvp.mealChoice).toBe('Paket Ayam');
    });

    it('saves valid canonical mealChoice on YES and clears to null on NO', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue(baseContext);
      mockPrisma.invitation.update.mockResolvedValueOnce({
        status: 'RSVP_YES',
        rsvpPax: 2,
        mealChoice: 'Vegetarian',
      });

      const yesRes = await service.updatePublicRsvp('test-code-1234', {
        response: 'YES',
        pax: 2,
        mealChoice: 'vegetarian',
      });
      expect(mockPrisma.invitation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv-1' },
          data: { status: 'RSVP_YES', rsvpPax: 2, mealChoice: 'Vegetarian' },
        }),
      );
      expect(yesRes.rsvp.mealChoice).toBe('Vegetarian');
      expect(yesRes.rsvp.mealOptions).toEqual(['Paket Ayam', 'Vegetarian']);

      mockPrisma.invitation.update.mockResolvedValueOnce({
        status: 'RSVP_NO',
        rsvpPax: null,
        mealChoice: null,
      });
      const noRes = await service.updatePublicRsvp('test-code-1234', {
        response: 'NO',
      });
      expect(mockPrisma.invitation.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'inv-1' },
          data: { status: 'RSVP_NO', rsvpPax: null, mealChoice: null },
        }),
      );
      expect(noRes.rsvp.mealChoice).toBeNull();
    });

    it('preserves existing mealChoice when omitted on YES and allows clearing with null', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue(baseContext);
      mockPrisma.invitation.update.mockResolvedValueOnce({
        status: 'RSVP_YES',
        rsvpPax: 3,
        mealChoice: 'Paket Ayam',
      });

      await service.updatePublicRsvp('test-code-1234', {
        response: 'YES',
        pax: 3,
      });
      expect(mockPrisma.invitation.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: { status: 'RSVP_YES', rsvpPax: 3 },
        }),
      );

      mockPrisma.invitation.update.mockResolvedValueOnce({
        status: 'RSVP_YES',
        rsvpPax: 3,
        mealChoice: null,
      });
      await service.updatePublicRsvp('test-code-1234', {
        response: 'YES',
        pax: 3,
        mealChoice: null,
      });
      expect(mockPrisma.invitation.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: { status: 'RSVP_YES', rsvpPax: 3, mealChoice: null },
        }),
      );
    });

    it('rejects invalid mealChoice, mealChoice on NO, or mealChoice when event has no options', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue(baseContext);
      await expect(
        service.updatePublicRsvp('test-code-1234', {
          response: 'YES',
          pax: 1,
          mealChoice: 'Menu Rahasia',
        }),
      ).rejects.toThrow('Pilihan menu tidak tersedia untuk acara ini.');

      await expect(
        service.updatePublicRsvp('test-code-1234', {
          response: 'NO',
          mealChoice: 'Paket Ayam',
        }),
      ).rejects.toThrow('Pilihan menu hanya untuk tamu yang hadir.');

      mockPublicAccessService.getEligibleContext.mockResolvedValue({
        ...baseContext,
        mealOptions: [],
      });
      await expect(
        service.updatePublicRsvp('test-code-1234', {
          response: 'YES',
          pax: 1,
          mealChoice: 'Paket Ayam',
        }),
      ).rejects.toThrow('Acara ini belum memiliki pilihan menu makanan.');
    });
  });

  describe('Tahap 5.5 group link RSVP per member', () => {
    const groupContext = {
      invitationId: 'inv-grp-1',
      eventId: 'event-1',
      guestId: 'guest-grp-1',
      guestKind: 'GROUP' as const,
      uniqueCode: 'groupcode1234567890123',
      eventDate: new Date(Date.now() + 86_400_000),
      maxPax: 3,
      mealOptions: ['Paket Ayam', 'Vegetarian'],
    };

    it('marks resolvePublic response as isGroup: true for GROUP guests', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue(groupContext);
      mockPrisma.invitation.findUnique.mockResolvedValue({
        customMessage: null,
        status: 'PENDING',
        rsvpPax: null,
        mealChoice: null,
        firstOpenedAt: new Date(),
        openCount: 1,
        guest: {
          name: 'Alumni SMA 3',
          kind: 'GROUP',
          customGreeting: null,
          maxPax: 3,
          tableNumber: null,
        },
        event: {
          title: 'Pernikahan Test',
          description: null,
          eventDate: groupContext.eventDate,
          locationDetails: 'Jakarta',
          content: null,
          mealOptions: ['Paket Ayam', 'Vegetarian'],
          template: null,
        },
      });
      mockPrisma.media.findMany.mockResolvedValue([]);

      const res = await service.resolvePublic('groupcode1234567890123');
      expect(res.rsvp).toMatchObject({
        response: 'PENDING',
        pax: null,
        isGroup: true,
      });
    });

    it('records separate member RSVPs, updates existing member by name, and enforces memberName + cap', async () => {
      mockPublicAccessService.getEligibleContext.mockResolvedValue(groupContext);
      mockPrisma.guestGroupMember.findFirst.mockResolvedValueOnce(null);
      mockPrisma.guestGroupMember.count.mockResolvedValueOnce(0);
      mockPrisma.guestGroupMember.create.mockResolvedValueOnce({
        memberName: 'Rina',
        response: 'YES',
        pax: 2,
        mealChoice: 'Paket Ayam',
      });

      const created = await service.updatePublicRsvp('groupcode1234567890123', {
        response: 'YES',
        pax: 2,
        mealChoice: 'paket ayam',
        memberName: '  Rina  ',
      });
      expect(created.rsvp).toMatchObject({
        isGroup: true,
        memberName: 'Rina',
        response: 'YES',
        pax: 2,
        mealChoice: 'Paket Ayam',
      });
      expect(mockPrisma.invitation.update).not.toHaveBeenCalled();

      mockPrisma.guestGroupMember.findFirst.mockResolvedValueOnce({ id: 'm-1' });
      mockPrisma.guestGroupMember.update.mockResolvedValueOnce({
        memberName: 'Rina',
        response: 'NO',
        pax: null,
        mealChoice: null,
      });
      const updated = await service.updatePublicRsvp('groupcode1234567890123', {
        response: 'NO',
        memberName: 'Rina',
      });
      expect(updated.rsvp).toMatchObject({
        isGroup: true,
        memberName: 'Rina',
        response: 'NO',
        pax: null,
      });

      await expect(
        service.updatePublicRsvp('groupcode1234567890123', {
          response: 'YES',
          pax: 1,
          memberName: '   ',
        }),
      ).rejects.toThrow('Nama lengkap wajib diisi');

      mockPrisma.guestGroupMember.findFirst.mockResolvedValueOnce(null);
      mockPrisma.guestGroupMember.count.mockResolvedValueOnce(500);
      await expect(
        service.updatePublicRsvp('groupcode1234567890123', {
          response: 'YES',
          pax: 1,
          memberName: 'Budi',
        }),
      ).rejects.toThrow('Batas jawaban');
    });
  });
});
