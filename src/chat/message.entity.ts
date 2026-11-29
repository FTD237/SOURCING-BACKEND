import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { User } from '../user/user.entity';

@Entity('messages')
@Index('IDX_MESSAGES_SENDER_RECIPIENT', ['senderId', 'recipientId'])
@Index('IDX_MESSAGES_RECIPIENT_READ', ['recipientId', 'isRead'])
export class Message {
  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_MESSAGES' })
  id: string;

  @ApiProperty({ example: 'Salut, comment ça va ?' })
  @Column({ type: 'text' })
  content: string;

  @ApiProperty({ example: false })
  @Column({ default: false })
  isRead: boolean;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  @Column({ type: 'timestamp', nullable: true })
  readAt: Date | null;

  @ApiProperty({ format: 'date-time' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ type: () => User })
  @ManyToOne(() => User, (user) => user.sentMessages, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'senderId',
    foreignKeyConstraintName: 'FK_MESSAGES_SENDER',
  })
  sender: User;

  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @Column('uuid')
  senderId: string;

  @ApiProperty({ type: () => User })
  @ManyToOne(() => User, (user) => user.receivedMessages, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'recipientId',
    foreignKeyConstraintName: 'FK_MESSAGES_RECIPIENT',
  })
  recipient: User;

  @ApiProperty({ example: '1aec5bef-7a21-47d1-b7f5-c2a3e1b57023' })
  @Column('uuid')
  recipientId: string;
}
