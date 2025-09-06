/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString } from 'class-validator';
import { Transform } from 'class-transformer';

export class UpdateProfileDto {
  @ApiProperty({
    example: 'John Doe',
    description: 'The first name of the user',
  })
  @IsString()
  first_name: string;

  @ApiProperty({ example: 'Smith', description: 'The last name of the user' })
  @IsString()
  last_name: string;

  @ApiProperty({
    example: 'http://example.com/avatar.jpg',
    description: 'The avatar URL of the user',
  })
  @IsString()
  @IsOptional()
  profile_image?: string;

  @ApiProperty({
    example: 'Dhaka',
    description: 'The city where the user lives',
  })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiProperty({
    example: 'Phone',
    description: 'The phone number of User',
  })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({
    example: 'Bangladesh',
    description: 'The country where the user lives',
  })
  @IsString()
  @IsOptional()
  country?: string;

  @ApiProperty({
    example: 'DK284516875157925.',
    description: 'License number of the user',
  })
  @IsString()
  @IsOptional()
  license_number?: string;

  @ApiProperty({
    example: '18-06-1997',
    description: 'The date of birth of user',
  })
  @IsString()
  @IsOptional()
  @Transform(({ value }) => (value ? new Date(value).toISOString() : undefined))
  @IsDateString()
  date_of_birth?: string;

  @ApiProperty({
    example: 'Flat 208, NN Tower, Sadek Khan Road, Mohammadpur, Dhaka',
    description: 'The address of the user',
  })
  @IsString()
  @IsOptional()
  address_line?: string;
}
