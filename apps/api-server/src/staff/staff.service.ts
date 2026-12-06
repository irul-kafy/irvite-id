import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { Role, Prisma } from 'database';
import * as argon2 from 'argon2';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { ResetStaffPasswordDto } from './dto/reset-staff-password.dto';
import { StaffQueryDto } from './dto/staff-query.dto';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  private selectSafeStaff() {
    return {
      id: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    };
  }

  async getCandidates() {
    const data = await this.prisma.user.findMany({
      where: {
        role: Role.STAFF,
        isActive: true,
      },
      select: {
        id: true,
        email: true,
      },
      orderBy: [{ email: 'asc' }, { id: 'asc' }],
    });

    return { data };
  }

  async getSupervisors() {
    const users = await this.prisma.user.findMany({
      where: {
        role: { in: [Role.SUPER_ADMIN, Role.ADMIN] },
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        role: true,
      },
      orderBy: [{ role: 'asc' }, { email: 'asc' }, { id: 'asc' }],
    });

    return { data: users };
  }

  async findAll(query: StaffQueryDto) {
    const { page = 1, limit = 20, search, status = 'all', role } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {
      role:
        role === 'ALL'
          ? { in: [Role.STAFF, Role.ADMIN, Role.TEMPLATE_EDITOR] }
          : role === 'ADMIN'
            ? Role.ADMIN
            : role === 'TEMPLATE_EDITOR'
              ? Role.TEMPLATE_EDITOR
              : Role.STAFF,
    };

    if (status === 'active') {
      where.isActive = true;
    } else if (status === 'inactive') {
      where.isActive = false;
    }

    if (search && search.trim() !== '') {
      where.email = {
        contains: search.trim().toLowerCase(),
      };
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              staffEvents: true,
              events: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.user.count({ where }),
    ]);

    const data = users.map((u) => ({
      id: u.id,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      assignedEventCount:
        u.role === Role.ADMIN
          ? (u._count?.events ?? 0)
          : (u._count?.staffEvents ?? 0),
    }));

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 0,
      },
    };
  }

  async create(dto: CreateStaffDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    try {
      const user = await this.prisma.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          role:
            dto.role === Role.ADMIN
              ? Role.ADMIN
              : dto.role === Role.TEMPLATE_EDITOR
                ? Role.TEMPLATE_EDITOR
                : Role.STAFF,
          isActive: true,
        },
        select: this.selectSafeStaff(),
      });

      return user;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email already in use');
      }
      throw error;
    }
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        staffEvents: {
          select: {
            createdAt: true,
            event: {
              select: {
                id: true,
                title: true,
                slug: true,
                status: true,
                eventDate: true,
              },
            },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        },
        events: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true,
            eventDate: true,
            updatedAt: true,
          },
          orderBy: [{ eventDate: 'desc' }, { id: 'asc' }],
        },
      },
    });

    if (
      !user ||
      (user.role !== Role.STAFF &&
        user.role !== Role.ADMIN &&
        user.role !== Role.TEMPLATE_EDITOR)
    ) {
      throw new NotFoundException('Staff not found');
    }

    const assignedEvents =
      user.role === Role.ADMIN
        ? (user.events ?? []).map((ev) => ({
            id: ev.id,
            title: ev.title,
            slug: ev.slug,
            status: ev.status,
            eventDate: ev.eventDate,
            assignedAt: ev.updatedAt,
          }))
        : (user.staffEvents ?? []).map((se) => ({
            id: se.event.id,
            title: se.event.title,
            slug: se.event.slug,
            status: se.event.status,
            eventDate: se.event.eventDate,
            assignedAt: se.createdAt,
          }));

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      assignedEvents,
    };
  }

  async update(id: string, dto: UpdateStaffDto) {
    if (dto.email === undefined && dto.isActive === undefined) {
      throw new BadRequestException(
        'At least one field (email, isActive) must be provided',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, email: true },
    });

    if (
      !user ||
      (user.role !== Role.STAFF &&
        user.role !== Role.ADMIN &&
        user.role !== Role.TEMPLATE_EDITOR)
    ) {
      throw new NotFoundException('Staff not found');
    }

    const dataToUpdate: Prisma.UserUpdateInput = {};

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail !== user.email) {
        const existing = await this.prisma.user.findUnique({
          where: { email: normalizedEmail },
        });
        if (existing) {
          throw new ConflictException('Email already in use');
        }
        dataToUpdate.email = normalizedEmail;
      }
    }

    if (dto.isActive !== undefined) {
      dataToUpdate.isActive = dto.isActive;
    }

    try {
      const updated = await this.prisma.user.update({
        where: { id },
        data: dataToUpdate,
        select: this.selectSafeStaff(),
      });

      return updated;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email already in use');
      }
      throw error;
    }
  }

  async resetPassword(id: string, dto: ResetStaffPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });

    if (
      !user ||
      (user.role !== Role.STAFF &&
        user.role !== Role.ADMIN &&
        user.role !== Role.TEMPLATE_EDITOR)
    ) {
      throw new NotFoundException('Staff not found');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    await this.prisma.user.update({
      where: { id },
      data: { passwordHash },
    });
  }
}
