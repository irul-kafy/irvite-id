import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateShowcaseTestimonialsDto {
  @IsObject()
  @IsNotEmpty()
  config!: Record<string, unknown>;
}

export class ToggleReviewVisibilityDto {
  @IsBoolean()
  isVisible!: boolean;
}

export class CreatePortalReviewDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(800)
  comment!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoUrl?: string;
}
