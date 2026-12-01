import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateSuperAdminAccountDto {
  @IsString()
  @IsNotEmpty({ message: 'Kata sandi saat ini wajib diisi.' })
  @MaxLength(128)
  currentPassword!: string;

  @IsOptional()
  @IsEmail({}, { message: 'Format alamat email baru tidak valid.' })
  @MaxLength(191)
  newEmail?: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Kata sandi baru minimal harus 8 karakter.' })
  @MaxLength(128)
  newPassword?: string;
}
