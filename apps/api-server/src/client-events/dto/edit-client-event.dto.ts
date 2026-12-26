import {
  IsDateString,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SaveContentGroupDto {
  /** Every field of the group; one that is left out is emptied. */
  @IsObject()
  values: Record<string, unknown>;

  /** Used only while the invitation has no ceremony. */
  @IsOptional()
  @IsDateString()
  eventDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  locationDetails?: string;
}

export class ChangeSlugDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  slug: string;
}

export class ChangeTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  themeCode: string;
}
