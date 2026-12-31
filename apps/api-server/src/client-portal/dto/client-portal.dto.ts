import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreatePortalGuestDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  customGreeting?: string | null;

  @IsOptional()
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  phoneNumber?: string | null;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxPax?: number;

  @IsOptional()
  @IsString()
  tableNumber?: string | null;

  @IsOptional()
  @IsIn(['PERSONAL', 'GROUP'])
  kind?: 'PERSONAL' | 'GROUP';
}

export class UpdatePortalGuestDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  customGreeting?: string | null;

  @IsOptional()
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  phoneNumber?: string | null;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxPax?: number;

  @IsOptional()
  @IsString()
  tableNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  mealChoice?: string | null;
}

export class UpdateMealOptionsDto {
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  mealOptions: string[];
}

export class SetPortalWaStatusDto {
  @IsBoolean()
  isSent: boolean;
}

export class CreateGiftNoteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  senderName: string;

  @IsIn(['TRANSFER', 'CASH', 'ITEM'])
  kind: 'TRANSFER' | 'CASH' | 'ITEM';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_000_000_000)
  amount?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  itemName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  thanked?: boolean;
}

export class UpdateGiftNoteDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  senderName?: string;

  @IsOptional()
  @IsIn(['TRANSFER', 'CASH', 'ITEM'])
  kind?: 'TRANSFER' | 'CASH' | 'ITEM';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_000_000_000)
  amount?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  itemName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  thanked?: boolean;
}

export class SetWishVisibilityDto {
  @IsBoolean()
  hidden: boolean;
}

export class UpdateGuestMessageTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  template?: string | null;
}
