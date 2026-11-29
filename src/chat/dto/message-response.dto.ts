import { ApiProperty } from '@nestjs/swagger';

export class ChatUserDto {
  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  id: string;

  @ApiProperty({ example: 'Fils' })
  nom: string;

  @ApiProperty({ example: 'Logan' })
  prenom: string;

  @ApiProperty({ example: 'logan@example.com' })
  email: string;
}

export class ConversationSummaryDto {
  @ApiProperty({ type: () => ChatUserDto })
  user: ChatUserDto;

  @ApiProperty({ example: 'Bonjour !' })
  lastMessage: string;

  @ApiProperty({ format: 'date-time' })
  lastMessageTime: Date;

  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  lastMessageSenderId: string;

  @ApiProperty({ example: 2 })
  unreadCount: number;
}

export class UnreadCountDto {
  @ApiProperty({ example: 3 })
  count: number;
}
