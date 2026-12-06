import { IsOptional, IsString, MinLength, MaxLength } from 'class-validator';

export class ClientRegisterDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(32)
  phone!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;
}

export class ClientLoginDto {
  @IsString()
  @MinLength(8)
  @MaxLength(32)
  phone!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;
}

export class ClientGoogleDto {
  @IsString()
  @MinLength(20)
  idToken!: string;
}

export class SaveClientDraftDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  baseTemplateId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  templateSlug!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(150)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  themeCode!: string;

  @IsOptional()
  customConfig?: Record<string, unknown>;

  @IsOptional()
  customData?: Record<string, unknown>;
}
