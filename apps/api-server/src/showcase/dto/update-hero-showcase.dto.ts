import { IsObject } from 'class-validator';

export class UpdateHeroShowcaseDto {
  @IsObject()
  config!: Record<string, unknown>;
}
