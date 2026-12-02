import { IsNotEmpty, IsUUID } from 'class-validator';

export class AssignEventSupervisorDto {
  @IsUUID('4', { message: 'ID akun Supervisor / Admin tidak valid.' })
  @IsNotEmpty({ message: 'Akun Supervisor / Admin wajib dipilih.' })
  userId!: string;
}
