import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Delete,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { EventsService } from './events.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { AssignEventSupervisorDto } from './dto/assign-supervisor.dto';
import { SetFamilyScannerDto } from './dto/set-family-scanner.dto';
import { EventListQueryDto } from './dto/event-list-query.dto';
import { WishListQueryDto } from './dto/wish-list-query.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { Role } from 'database';

@Roles(Role.SUPER_ADMIN, Role.ADMIN)
@Controller(['api/v1/events', 'events'])
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() createEventDto: CreateEventDto,
  ) {
    return this.eventsService.create(user.id, createEventDto, user.role);
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: EventListQueryDto,
  ) {
    return this.eventsService.findAll(user.id, user.role, query);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthenticatedUser) {
    return this.eventsService.summary(user.id, user.role);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.eventsService.findOne(id, user.id, user.role);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateEventDto: UpdateEventDto,
  ) {
    return this.eventsService.update(id, user.id, user.role, updateEventDto);
  }

  @Roles(Role.SUPER_ADMIN)
  @Patch(':id/supervisor')
  assignSupervisor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignEventSupervisorDto,
  ) {
    return this.eventsService.assignSupervisor(id, dto.userId, user);
  }

  @Patch(':id/family-scanner')
  setFamilyScanner(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetFamilyScannerDto,
  ) {
    return this.eventsService.setFamilyScanner(id, dto.enabled, user);
  }
  @Delete(':id/permanent')
  async permanentDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.eventsService.permanentDelete(id, user.id, user.role);
  }

  @Delete(':id')
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.eventsService.archive(id, user.id, user.role);
  }

  @Post(':id/restore')
  async restore(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.eventsService.restore(id, user.id, user.role);
  }

  @Get(':id/wishes')
  async getWishes(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: WishListQueryDto,
  ) {
    return this.eventsService.getAdminWishes(id, user.id, user.role, query);
  }

  @Delete(':id/wishes/:wishId')
  async deleteWish(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('wishId') wishId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.eventsService.deleteWish(id, wishId, user.id, user.role);
  }
}
