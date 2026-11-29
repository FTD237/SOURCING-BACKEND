import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

export const MESSAGE_MAX_LENGTH = 5000;

export class SendDirectMessageDto {
  @ApiProperty({
    example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023',
    description: 'ID (uuid) du destinataire',
  })
  @IsUUID()
  recipientId: string;

  @ApiProperty({
    example: 'Salut, comment ça va ?',
    description: 'Contenu du message',
    maxLength: MESSAGE_MAX_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(MESSAGE_MAX_LENGTH)
  content: string;
}

export class MarkConversationReadDto {
  @ApiProperty({
    example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023',
    description: "ID de l'interlocuteur dont les messages sont marqués lus",
  })
  @IsUUID()
  otherUserId: string;
}

export class TypingDto {
  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @IsUUID()
  recipientId: string;
}
