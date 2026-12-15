import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength, MaxLength, Matches, IsOptional, IsIn } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: '0241234567', description: 'Ghana phone number (10 digits, local format)' })
  @IsString()
  @Matches(/^[0-9+\s]{9,20}$/, { message: 'phone must be a valid Ghana phone number' })
  phone: string;

  @ApiProperty({ example: '123456', minLength: 4, maxLength: 6 })
  @IsString()
  @MinLength(4)
  @MaxLength(6)
  @Matches(/^\d{4,6}$/)
  pin: string;

  @IsOptional() @IsIn(['totp','recovery'])
  factorKind?:'totp'|'recovery';

  @IsOptional() @IsString() @Matches(/^(?:\d{6}|[A-Za-z0-9_-]{22})$/)
  factorCode?:string;
}
