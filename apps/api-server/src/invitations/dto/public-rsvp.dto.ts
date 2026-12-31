import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class PublicRsvpDto {
  @IsIn(['YES', 'NO'])
  response: 'YES' | 'NO';

  @IsOptional()
  @IsInt()
  @Min(1)
  pax?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  mealChoice?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  memberName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}
